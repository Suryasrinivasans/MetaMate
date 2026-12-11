import { z } from 'zod';
import { environment } from '../config/environment.js';
import { waitForKokoro } from '../integrations/kokoroClient.js';
import { prewarmSpeech } from '../integrations/ttsClient.js';
import { connectAgent, disconnectAgent, getConnection, onParticipantChange } from '../integrations/livekitAgentClient.js';
import { groqJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { BROWSER_PLANNER_SYSTEM, RECAP_SYSTEM, TOUR_NARRATION_SYSTEM, TOUR_PLAN_SYSTEM } from '../prompts/prompts.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import { setSessionCalendarEvent } from '../storage/escalationStore.js';
import { logger } from '../utils/logger.js';
import {
  getBrowserState,
  hasBrowser,
  observe,
  performAction,
  startBrowserSession,
  loginBrowserSession,
  stopBrowserSession,
  type ActionResult,
  type BrowserAction,
} from './browserAutomationService.js';
import { generateAnalytics } from './analyticsService.js';
import { agentSay, decide, recordUtterance } from './conversationService.js';
import { escalate, handoffs, resolveEscalation, setHandoffResumeHandler } from './escalationService.js';
import { buildResumeLine, createHandback, type HandbackResult, type RecapDeps } from './handback.js';
import { composeResumeLine, isContinueCue, isFillerUtterance } from './handoffMessages.js';
import { getEscalation } from '../storage/escalationStore.js';
import { handleRescheduleReply, rescheduleDeps } from './followUpScheduler.js';
import { teamMemberIdFromIdentity, type ParticipantInfo } from './handoffCoordinator.js';
import { getKnowledgeText } from './productLearningService.js';
import { runTour, stopTour, tourActivity, type TourModule } from './demoTourService.js';
import { emitAgentStatus, emitLifecycle, emitSessionError, publish, setStatus } from './sessionHooks.js';
import { startScreenShare, stopScreenShare } from './screenShareService.js';
import { startVoice, stopVoice, whenSpeechIdle } from './voiceService.js';
import { findNextSlots, scheduleMeeting } from './teamAvailabilityService.js';
import { getSpeaker, isSessionQuiet as isQuiet, setSessionStatusQuiet } from './agentState.js';

const MAX_BROWSER_STEPS = 5;

/** Tests can switch the guided tour off without touching the environment. */
let tourOverride: boolean | null = null;
export function setTourEnabledOverride(enabled: boolean | null): void {
  tourOverride = enabled;
}
const tourEnabled = (): boolean => tourOverride ?? environment.demoTour;

/** One browser action sequence at a time per session (the tour and a prospect request share the page). */
const browserLocks = new Map<string, Promise<unknown>>();
async function withBrowserLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const previous = browserLocks.get(sessionId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  browserLocks.set(sessionId, run);
  try {
    return await run;
  } finally {
    if (browserLocks.get(sessionId) === run) browserLocks.delete(sessionId);
  }
}

const plannerSchema = z.object({
  action: z.enum(['click', 'fill', 'navigate', 'scroll', 'go_back', 'done']).catch('done'),
  index: z.number().nullable().default(null),
  text: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  narration: z.string().default(''),
  done: z.boolean().default(false),
});

function toAction(plan: z.infer<typeof plannerSchema>): BrowserAction | null {
  switch (plan.action) {
    case 'click':
      return plan.index === null ? null : { type: 'click', index: plan.index };
    case 'fill':
      return plan.index === null || plan.text === null ? null : { type: 'fill', index: plan.index, text: plan.text };
    case 'navigate':
      return plan.url ? { type: 'navigate', url: plan.url } : null;
    case 'scroll':
      return { type: 'scroll', direction: 'down' };
    case 'go_back':
      return { type: 'go_back' };
    default:
      return null;
  }
}

/**
 * Feeds LiveKit join/leave events to the handoff coordinator (the only source of "the expert joined").
 * Normally reuses the voice/screen-share connection; if neither opened one, the agent connects anyway,
 * otherwise an expert who really joined would be reported as "couldn't join".
 */
async function watchParticipants(sessionId: string, roomName: string): Promise<void> {
  let connection = getConnection(roomName);
  if (!connection) {
    try {
      connection = await connectAgent(roomName);
    } catch (error) {
      logger.warn('Agent room connection unavailable; expert joins cannot be detected', {
        sessionId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
      });
      return;
    }
  }
  const info = (p: { identity: string; name?: string; attributes: Record<string, string> }): ParticipantInfo => ({
    identity: p.identity,
    name: p.name ?? null,
    role: p.attributes?.['role'] ?? null,
    sessionId: p.attributes?.['sessionId'] ?? null,
  });
  const report = (error: unknown) => logger.warn('Participant event handling failed', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
  onParticipantChange(connection, {
    joined: (p) => void handoffs.onParticipantJoined(sessionId, info(p)).catch(report),
    left: (p) => void handoffs.onParticipantLeft(sessionId, info(p)).catch(report),
  });
}

async function idleIfSilent(sessionId: string): Promise<void> {
  if (!getSpeaker(sessionId)) await emitAgentStatus(sessionId, 'IDLE');
}

/** Sessions whose browser is still on the login page: the agent signs in on screen after greeting. */
const pendingLogin = new Map<string, string>();

function greetingText(prospectName: string, productName: string, signingIn = false): string {
  const signIn = signingIn ? " First, I'll sign in with our demo account." : '';
  return tourEnabled()
    ? `Hi ${prospectName}, I'm MetaMate, an AI assistant. I'll give you a guided tour of ${productName}, module by module. Feel free to stop me at any time with a question.${signIn}`
    : `Hi ${prospectName}, I'm MetaMate, an AI assistant. I'll walk you through ${productName}. What would you like to see first?`;
}

/** Phase-1 contract for Dev A: AI joins the session and greets. Voice joins the room in voiceService. */
export async function startAgent(sessionId: string): Promise<void> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  if (environment.livekit.url && environment.livekit.apiKey && environment.livekit.apiSecret) {
    try {
      await startVoice(sessionId, ctx.session.roomName, {
        onProspect: async (text) => {
          await handleProspectText(sessionId, text);
        },
        onHuman: async (text, participant) => {
          await handleHumanUtterance(sessionId, text, teamMemberIdFromIdentity(participant.identity), participant.name || null);
        },
      });
    } catch (error) {
      logger.warn('Voice unavailable; continuing with text only', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
    // Expert join detection needs only the agent's room connection (screen share also opens it), not voice.
    await watchParticipants(sessionId, ctx.session.roomName);
  }
  const loginProductId = pendingLogin.get(sessionId);
  pendingLogin.delete(sessionId);
  await agentSay(sessionId, greetingText(ctx.prospect.name, ctx.product.name, Boolean(loginProductId)));
  if (loginProductId && hasBrowser(sessionId)) {
    // Sign in on the shared screen while the greeting plays, so the prospect watches the login.
    const loggedIn = await withBrowserLock(sessionId, () => loginBrowserSession(sessionId, loginProductId)).catch(() => false);
    logger.info('Test-account login', { sessionId, loggedIn });
    if (loggedIn === false) await agentSay(sessionId, "I couldn't sign in automatically, so I'll show what's available from here.");
  }
  await idleIfSilent(sessionId);
  if (tourEnabled() && hasBrowser(sessionId)) startGuidedTour(sessionId, ctx.product.id, ctx.product.name);
}

/** Starts the guided tour in the background (best effort; never blocks or fails the demo). */
function startGuidedTour(sessionId: string, productId: string, productName: string): void {
  void runTour(sessionId, {
    productName,
    planModules: () => planTourModules(sessionId, productId, productName),
    navigateTo: async (goal, shouldStop) => (await runBrowserGoal(sessionId, goal, shouldStop)).verified,
    openModule: (module) => clickModuleLink(sessionId, module.title),
    narrate: (module) => narrateModule(sessionId, productId, module),
    say: (text) => agentSay(sessionId, text),
    waitSpeechIdle: () => whenSpeechIdle(sessionId),
    isBlocked: () => isQuiet(sessionId) || Boolean(handoffs.get(sessionId)) || Boolean(handoffs.getRescheduleOffer(sessionId)),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  })
    .then((presented) => logger.info('Guided tour finished', { sessionId, presented }))
    .catch(() => undefined);
}

const tourPlanSchema = z.object({
  modules: z.array(z.object({ title: z.string().default(''), goal: z.string().nullable().default(null) })).catch([]),
});

async function planTourModules(sessionId: string, productId: string, productName: string): Promise<TourModule[]> {
  const obs = await observe(sessionId);
  const nav = obs.elements
    .filter((e) => (e.kind === 'nav' || e.kind === 'link') && e.text.trim())
    .map((e) => e.text.trim().slice(0, 40))
    .slice(0, 40);
  const knowledge = await getKnowledgeText(productId, 2000).catch(() => '');
  try {
    const plan = tourPlanSchema.parse(
      await groqJson<unknown>([
        { role: 'system', content: TOUR_PLAN_SYSTEM },
        {
          role: 'user',
          content: `Product: ${productName}\nProduct notes:\n${knowledge}\n<page_content>\nCurrent page: ${obs.title} (${obs.url})\nText: ${obs.text.slice(0, 1200)}\nNavigation labels: ${JSON.stringify(nav)}\n</page_content>`,
        },
      ]),
    );
    if (plan.modules.length > 0) return plan.modules;
  } catch (error) {
    logger.warn('Tour planning failed; presenting the current page only', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
  }
  return [{ title: obs.title || productName, goal: null }];
}

/**
 * Fast path for tour navigation: clicks the menu or link whose label matches the module title,
 * with no AI calls. Returns false (the caller then falls back to the AI browser loop) when no
 * label matches or the click did not visibly change the page.
 */
async function clickModuleLink(sessionId: string, title: string): Promise<boolean> {
  const want = title.trim().toLowerCase();
  if (!want) return false;
  return withBrowserLock(sessionId, async () => {
    const obs = await observe(sessionId);
    const links = obs.elements.filter((e) => e.kind === 'nav' || e.kind === 'link');
    const match =
      links.find((e) => e.text.trim().toLowerCase() === want) ??
      links.find((e) => {
        const text = e.text.trim().toLowerCase();
        return text.length >= 3 && (want.startsWith(text) || text.startsWith(want));
      });
    if (!match) return false;
    const result = await performAction(sessionId, { type: 'click', index: match.index }).catch(() => null);
    return Boolean(result?.verified);
  });
}

async function narrateModule(sessionId: string, productId: string, module: TourModule): Promise<string> {
  const obs = await observe(sessionId);
  const knowledge = await getKnowledgeText(productId, 1500).catch(() => '');
  const out = await groqJson<{ narration?: unknown }>([
    { role: 'system', content: TOUR_NARRATION_SYSTEM },
    {
      role: 'user',
      content: `Module: ${module.title}\nProduct notes:\n${knowledge}\n<page_content>\nURL: ${obs.url}\nTitle: ${obs.title}\nText: ${obs.text.slice(0, 1800)}\n</page_content>`,
    },
  ]);
  return typeof out.narration === 'string' ? out.narration.trim().slice(0, 600) : '';
}

/** Safe to call twice. */
export async function stopAgent(sessionId: string): Promise<void> {
  stopTour(sessionId);
  await stopVoice(sessionId);
  handoffs.clearSession(sessionId);
  setSessionStatusQuiet(sessionId, false);
}

/** All-in-one start used by the dev runtime route; Dev A can instead call the individual pieces. */
export async function startDemo(sessionId: string): Promise<{ liveUrl: string | undefined }> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  const { product, session } = ctx;
  // Synthesize the greeting while the browser starts (~1 min), so the agent speaks as soon as it joins.
  const hasTestAccount = Boolean(product.testUsername && product.testPasswordEncrypted);
  void prewarmSpeech(sessionId, greetingText(ctx.prospect.name, product.name, hasTestAccount));

  try {
    await setStatus(sessionId, 'INITIALIZING');
    await emitLifecycle(sessionId, 'session:initializing');

    // Local voice must be loaded before the call starts (the model takes a while on a cold start).
    if (environment.tts.provider === 'kokoro' && !(await waitForKokoro(120_000))) {
      logger.warn('Kokoro not ready; voice will use the fallback provider or text only', { sessionId });
    }

    // The demo never waits for product learning (it takes minutes and needs the only browser slot):
    // stored knowledge is used when there is some; otherwise the agent works from the live page.

    // Open on the login page and share it first; the agent signs in on screen after its greeting.
    const { liveUrl, state } = await startBrowserSession(sessionId, product.id, { deferLogin: true });
    if (hasTestAccount) pendingLogin.set(sessionId, product.id);
    const screenShare = await startScreenShare(sessionId, session.roomName);
    await publish(sessionId, 'browser:ready', { state, screenShare });

    await setStatus(sessionId, 'READY');
    await emitLifecycle(sessionId, 'session:ready');
    await setStatus(sessionId, 'IN_PROGRESS', { startedAt: new Date() });
    await emitLifecycle(sessionId, 'session:started');
    await startAgent(sessionId);
    return { liveUrl };
  } catch (error) {
    await cleanupResources(sessionId, session.roomName);
    const code = error instanceof AppError ? error.code : 'DEMO_START_FAILED';
    await setStatus(sessionId, 'FAILED', { failureReason: code }).catch(() => undefined);
    await emitSessionError(sessionId, code, 'The demo could not be started. Please try again.');
    throw error;
  }
}

/** Text entry point (also the fallback when voice fails). Phase-2 contract for Dev A. */
export async function handleProspectText(sessionId: string, text: string): Promise<{ reply: string; intent: string }> {
  return handleProspectMessage(sessionId, text);
}

/** Handles one prospect utterance end to end and returns what the agent said. Pauses the guided tour meanwhile. */
export async function handleProspectMessage(sessionId: string, text: string): Promise<{ reply: string; intent: string }> {
  // "Thank you." / "so" alone: nothing to answer, and often speech-to-text noise. Not recorded, no reply,
  // and the tour keeps going.
  if (isFillerUtterance(text)) return { reply: '', intent: 'IGNORED' };
  tourActivity(sessionId, 'start');
  try {
    return await answerProspect(sessionId, text);
  } finally {
    tourActivity(sessionId, 'end');
  }
}

async function answerProspect(sessionId: string, text: string): Promise<{ reply: string; intent: string }> {
  if (isQuiet(sessionId)) {
    // A human is handling the conversation: record, but do not answer.
    const ctx = await getSessionContext(sessionId);
    await recordUtterance(sessionId, 'PROSPECT', text.trim().slice(0, 1000), ctx?.prospect.name ?? null);
    return { reply: '', intent: 'HANDOFF_QUIET' };
  }

  // After "nobody could join", the next reply may be a day and time for a call with the expert.
  const offer = handoffs.getRescheduleOffer(sessionId);
  if (offer) {
    const result = await handleRescheduleReply(sessionId, text, offer, rescheduleDeps);
    handoffs.setRescheduleOffer(sessionId, result.handled && !result.done ? { ...offer, attempts: result.attempts } : null);
    if (result.handled) {
      const ctx = await getSessionContext(sessionId);
      await recordUtterance(sessionId, 'PROSPECT', text.trim().slice(0, 1000), ctx?.prospect.name ?? null);
      await agentSay(sessionId, result.reply);
      await idleIfSilent(sessionId);
      return { reply: result.reply, intent: 'SCHEDULE' };
    }
  }

  const currentPage = hasBrowser(sessionId)
    ? await observe(sessionId).then((o) => `${o.title} (${o.url})`).catch(() => 'unknown')
    : 'no browser open';
  let decision;
  try {
    decision = await decide(sessionId, text, currentPage);
  } catch (error) {
    if (!(error instanceof AppError) || !error.code.startsWith('AI_')) throw error;
    // AI provider hiccup: keep the call alive instead of failing the request.
    const apology = 'Sorry, I lost my train of thought for a second. Could you say that again?';
    await agentSay(sessionId, apology);
    await idleIfSilent(sessionId);
    return { reply: apology, intent: 'ERROR' };
  }

  let reply = decision.reply;
  switch (decision.intent) {
    case 'ESCALATE': {
      const outcome = await escalate({
        sessionId,
        question: text,
        reason: decision.escalation?.reason || 'Requires a human',
        category: decision.escalation?.category ?? 'UNKNOWN_ANSWER',
      });
      // The coordinator silences the agent only for a real live handoff (owner + invitation); a follow-up
      // does not. ALREADY_ACTIVE returns '' so nothing is said twice.
      reply = outcome.agentMessage;
      break;
    }
    case 'SHOW':
      if (decision.browserGoal && hasBrowser(sessionId)) {
        await agentSay(sessionId, reply);
        reply = await pursueBrowserGoal(sessionId, decision.browserGoal);
      }
      break;
    case 'SCHEDULE':
      reply = await scheduleFollowUp(sessionId, reply);
      break;
    case 'END':
      await agentSay(sessionId, reply);
      await endDemo(sessionId);
      return { reply, intent: decision.intent };
    case 'ANSWER':
      break;
  }

  await agentSay(sessionId, reply);
  await idleIfSilent(sessionId);
  return { reply, intent: decision.intent };
}

/**
 * Plan-act loop. The planner proposes ONE whitelisted action at a time; browserAutomationService
 * enforces policy and verifies the effect. Success is claimed only after a verified action.
 */
async function pursueBrowserGoal(sessionId: string, goal: string): Promise<string> {
  const { verified, narration, failure } = await runBrowserGoal(sessionId, goal);
  if (verified) return narration || "Here's what that looks like.";
  return `I wasn't able to do that on screen (${failure || 'I could not find the right control'}). Would you like me to describe it instead?`;
}

/** Runs the plan-act loop under the session's browser lock. `shouldStop` ends it between steps (tour interrupted). */
async function runBrowserGoal(
  sessionId: string,
  goal: string,
  shouldStop: () => boolean = () => false,
): Promise<{ verified: boolean; narration: string; failure: string }> {
  return withBrowserLock(sessionId, () => browserGoalSteps(sessionId, goal, shouldStop));
}

async function browserGoalSteps(sessionId: string, goal: string, shouldStop: () => boolean): Promise<{ verified: boolean; narration: string; failure: string }> {
  let lastNarration = '';
  let anyVerified = false;
  let lastFailure = '';
  let failures = 0;
  for (let step = 0; step < MAX_BROWSER_STEPS; step++) {
    if (shouldStop()) break;
    const obs = await observe(sessionId);
    const plan = plannerSchema.parse(
      await groqJson<unknown>([
        { role: 'system', content: BROWSER_PLANNER_SYSTEM },
        {
          role: 'user',
          content: `Goal: ${goal}\n<page_content>\nURL: ${obs.url}\nTitle: ${obs.title}\nText: ${obs.text.slice(0, 1500)}\nElements: ${JSON.stringify(obs.elements)}\n</page_content>`,
        },
      ]),
    );
    if (plan.done || plan.action === 'done') {
      if (plan.narration && anyVerified && !lastNarration) lastNarration = plan.narration;
      break;
    }
    const action = toAction(plan);
    if (!action) break;

    await publish(sessionId, 'browser:navigating', { url: obs.url, description: plan.narration || `${action.type}` });
    let result: ActionResult;
    try {
      result = await performAction(sessionId, action);
    } catch (error) {
      const recoverable = error instanceof AppError && error.code === 'ACTION_NOT_ALLOWED';
      await publish(sessionId, 'browser:error', { message: error instanceof AppError ? error.message : 'Browser action failed', recoverable });
      lastFailure = error instanceof AppError ? error.message : 'the page did not respond';
      logger.warn('Browser action failed', { sessionId, action: action.type, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
      // Policy refusals are final. A timeout/stale element (page changed or was still loading under CPU
      // load) gets one fresh observe + re-plan before giving up.
      if (recoverable || ++failures >= 2) break;
      continue;
    }
    await publish(sessionId, 'browser:action-completed', { action: result.action, description: result.description, state: result.state });
    if (result.verified) {
      anyVerified = true;
      if (plan.narration) lastNarration = plan.narration;
    } else {
      lastFailure = 'nothing on the page changed';
    }
  }

  return { verified: anyVerified, narration: lastNarration, failure: lastFailure };
}

async function scheduleFollowUp(sessionId: string, fallbackReply: string): Promise<string> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) return fallbackReply;
  try {
    const [slot] = await findNextSlots(1);
    if (!slot) return "I couldn't find a free slot right now, so I'll have the team reach out to you.";
    const event = await scheduleMeeting({
      start: slot,
      prospectName: ctx.prospect.name,
      prospectEmail: ctx.prospect.email,
      productName: ctx.product.name,
      owner: null,
      agenda: 'Follow-up product demo',
    });
    await setSessionCalendarEvent(sessionId, event.eventId);
    return `I've booked us in for ${slot.toUTCString()} and sent a calendar invite to ${ctx.prospect.email}.`;
  } catch {
    return "I couldn't reach the calendar just now, so I'll have the team send you an invite.";
  }
}

// ---- Handback (Phase 3): one idempotent path for the spoken cue, the API and recovery ----

const recapDeps: RecapDeps = {
  escalationStartedAt: async (escalationId) => (await getEscalation(escalationId))?.createdAt ?? null,
  lines: async (sessionId) => (await listMessages(sessionId)).map((m) => ({ speaker: m.speaker, text: m.text, createdAt: m.createdAt })),
  async summarise({ expertName, transcript }) {
    const out = await groqJson<{ recap?: unknown }>([
      { role: 'system', content: RECAP_SYSTEM },
      { role: 'user', content: `Teammate: ${expertName ?? 'a teammate'}\n<transcript>\n${transcript}\n</transcript>` },
    ]);
    return typeof out.recap === 'string' ? out.recap : '';
  },
  pageTitle: async (sessionId) => (hasBrowser(sessionId) ? (await getBrowserState(sessionId)).pageTitle : null),
};

/**
 * Handbacks requested over HTTP: the recap is spoken in the background so the request returns as soon
 * as the escalation is resolved (speech can take several seconds). `cancelled` = the prospect withdrew
 * the request before the expert joined, so there is nothing to thank them for or recap.
 */
const apiHandbacks = new Map<string, { cancelled: boolean }>();

/** Returns control to the agent. Resumes the walkthrough from the current screen (no navigation). */
export const handBack = createHandback({
  coordinator: handoffs,
  resolve: async (escalationId) => ({ changed: (await resolveEscalation(escalationId)).changed }),
  async resume(sessionId, { escalationId, expertName, leadIn }) {
    setSessionStatusQuiet(sessionId, false);
    await setStatus(sessionId, 'IN_PROGRESS');
    const viaApi = apiHandbacks.get(escalationId);
    apiHandbacks.delete(escalationId);
    const speak = async () => {
      const line = viaApi?.cancelled
        ? composeResumeLine('No problem, we can carry on without waiting.', await recapDeps.pageTitle(sessionId).catch(() => null))
        : await buildResumeLine(sessionId, { escalationId, expertName }, recapDeps);
      await agentSay(sessionId, leadIn ? `${leadIn} ${line}` : line);
      await idleIfSilent(sessionId);
    };
    if (!viaApi) return speak();
    void speak().catch((error: unknown) =>
      logger.warn('Resume line failed', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }),
    );
  },
});

/**
 * POST /escalations/:id/resolve (the route has already authorised the caller). Idempotent; returns
 * once the escalation is resolved and the agent unmuted, while the resume line is still being spoken.
 */
export async function handBackFromApi(sessionId: string, escalationId: string, by: 'EXPERT' | 'PROSPECT'): Promise<HandbackResult> {
  const active = handoffs.get(sessionId);
  const cancelled = by === 'PROSPECT' && active?.escalationId === escalationId && active.phase === 'WAITING_FOR_EXPERT';
  apiHandbacks.set(escalationId, { cancelled });
  try {
    return await handBack(sessionId, { escalationId, actor: { kind: 'API' } });
  } finally {
    apiHandbacks.delete(escalationId);
  }
}

/** Hands the active handoff back to the agent (recovery, tests). Idempotent. */
export async function onEscalationResolved(sessionId: string): Promise<HandbackResult> {
  const result = await handBack(sessionId, { actor: { kind: 'SYSTEM' } });
  // Never leave the agent silenced without a live handoff behind it.
  if (!handoffs.get(sessionId) && isQuiet(sessionId)) setSessionStatusQuiet(sessionId, false);
  return result;
}

// The expert left and did not come back: say so, then resume exactly like a handback.
setHandoffResumeHandler(async (sessionId, escalationId, line) => {
  await handBack(sessionId, { escalationId, actor: { kind: 'SYSTEM' }, leadIn: line });
});

/**
 * A teammate spoke (recorded either way). "MetaMate, continue" from the ASSIGNED expert of the active
 * handoff hands control back; from anyone else it changes nothing. Returns true if the agent resumed.
 */
export async function handleHumanUtterance(sessionId: string, text: string, teamMemberId: string | null, name: string | null): Promise<boolean> {
  // A failed transcript write (e.g. the member row was removed mid-call) must not swallow the cue.
  await recordUtterance(sessionId, 'HUMAN', text.trim().slice(0, 1000), name, teamMemberId ?? undefined).catch((error: unknown) =>
    logger.warn('Could not record teammate line', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }),
  );
  if (!isContinueCue(text)) return false;
  return (await handBack(sessionId, { actor: { kind: 'CUE', teamMemberId } })).resumed;
}

async function cleanupResources(sessionId: string, roomName?: string): Promise<void> {
  await stopScreenShare(sessionId).catch(() => undefined);
  if (roomName) await disconnectAgent(roomName).catch(() => undefined);
  await stopBrowserSession(sessionId).catch(() => undefined);
  handoffs.clearSession(sessionId);
  setSessionStatusQuiet(sessionId, false);
}

/** Idempotent. Releases the browser, screen share and agent state, completes the session, starts analytics. */
export async function endDemo(sessionId: string): Promise<void> {
  const ctx = await getSessionContext(sessionId);
  const alreadyDone = ctx?.session.status === 'COMPLETED';
  await stopAgent(sessionId);
  await cleanupResources(sessionId, ctx?.session.roomName);
  if (alreadyDone || !ctx) return;
  await setStatus(sessionId, 'COMPLETED', { endedAt: new Date() });
  await emitLifecycle(sessionId, 'session:ended');
  // Analytics is best-effort and must not block ending the call.
  generateAnalytics(sessionId).catch((error: unknown) =>
    logger.warn('Analytics generation failed', { sessionId, error: error instanceof Error ? error.message : String(error) }),
  );
}

export { getBrowserState };
