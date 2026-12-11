import { z } from 'zod';
import { environment } from '../config/environment.js';
import { waitForKokoro } from '../integrations/kokoroClient.js';
import { prewarmSpeech } from '../integrations/ttsClient.js';
import { disconnectAgent } from '../integrations/livekitAgentClient.js';
import { groqJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { BROWSER_PLANNER_SYSTEM, RECAP_SYSTEM } from '../prompts/prompts.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import { setSessionCalendarEvent } from '../storage/escalationStore.js';
import { logger } from '../utils/logger.js';
import {
  getBrowserState,
  hasBrowser,
  observe,
  performAction,
  startBrowserSession,
  stopBrowserSession,
  type ActionResult,
  type BrowserAction,
} from './browserAutomationService.js';
import { generateAnalytics } from './analyticsService.js';
import { agentSay, decide, recordUtterance } from './conversationService.js';
import { escalate, resolveEscalation } from './escalationService.js';
import { learnProduct } from './productLearningService.js';
import { emitAgentStatus, emitLifecycle, emitSessionError, publish, setStatus } from './sessionHooks.js';
import { startScreenShare, stopScreenShare } from './screenShareService.js';
import { startVoice, stopVoice } from './voiceService.js';
import { findNextSlots, scheduleMeeting } from './teamAvailabilityService.js';
import { getQuietEscalationId, getSpeaker, isSessionQuiet as isQuiet, setSessionStatusQuiet } from './agentState.js';

const MAX_BROWSER_STEPS = 5;
const CONTINUE_CUE = /\bmeta\s?mate\b[\s,.:;-]*(please\s+)?(continue|resume|carry on|go ahead)\b/i;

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

async function idleIfSilent(sessionId: string): Promise<void> {
  if (!getSpeaker(sessionId)) await emitAgentStatus(sessionId, 'IDLE');
}

function greetingText(prospectName: string, productName: string): string {
  return `Hi ${prospectName}, I'm MetaMate, an AI assistant. I'll walk you through ${productName}. What would you like to see first?`;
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
          await handleHumanUtterance(sessionId, text, participant.attributes?.['teamMemberId'] || null, participant.name || null);
        },
      });
    } catch (error) {
      logger.warn('Voice unavailable; continuing with text only', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
  }
  await agentSay(sessionId, greetingText(ctx.prospect.name, ctx.product.name));
  await idleIfSilent(sessionId);
}

/** Safe to call twice. */
export async function stopAgent(sessionId: string): Promise<void> {
  await stopVoice(sessionId);
  setSessionStatusQuiet(sessionId, false);
}

/** All-in-one start used by the dev runtime route; Dev A can instead call the individual pieces. */
export async function startDemo(sessionId: string): Promise<{ liveUrl: string | undefined }> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  const { product, session } = ctx;
  // Synthesize the greeting while the browser starts (~1 min), so the agent speaks as soon as it joins.
  void prewarmSpeech(sessionId, greetingText(ctx.prospect.name, product.name));

  try {
    await setStatus(sessionId, 'INITIALIZING');
    await emitLifecycle(sessionId, 'session:initializing');

    // Local voice must be loaded before the call starts (the model takes a while on a cold start).
    if (environment.tts.provider === 'kokoro' && !(await waitForKokoro(120_000))) {
      logger.warn('Kokoro not ready; voice will use the fallback provider or text only', { sessionId });
    }

    // Reuses stored knowledge when the product was already learned.
    await learnProduct(product.id).catch((error: unknown) => {
      if (error instanceof AppError && error.code === 'LEARNING_IN_PROGRESS') return;
      logger.warn('Continuing demo without fresh product knowledge', { sessionId });
    });

    const { liveUrl, state, loggedIn } = await startBrowserSession(sessionId, product.id);
    const screenShare = await startScreenShare(sessionId, session.roomName);
    await publish(sessionId, 'browser:ready', { state, screenShare });
    if (loggedIn !== null) logger.info('Test-account login', { sessionId, loggedIn });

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

/** Handles one prospect utterance end to end and returns what the agent said. */
export async function handleProspectMessage(sessionId: string, text: string): Promise<{ reply: string; intent: string }> {
  if (isQuiet(sessionId)) {
    // A human is handling the conversation: record, but do not answer.
    const ctx = await getSessionContext(sessionId);
    await recordUtterance(sessionId, 'PROSPECT', text.trim().slice(0, 1000), ctx?.prospect.name ?? null);
    return { reply: '', intent: 'HANDOFF_QUIET' };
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
      try {
        const outcome = await escalate({
          sessionId,
          question: text,
          reason: decision.escalation?.reason || 'Requires a human',
          category: decision.escalation?.category ?? 'UNKNOWN_ANSWER',
        });
        reply = outcome.agentMessage;
        // Only a real live handoff silences the agent; a booked follow-up does not.
        if (outcome.kind === 'LIVE_HANDOFF') setSessionStatusQuiet(sessionId, true, outcome.escalation.id);
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== 'ESCALATION_ACTIVE') throw error;
        reply = "I've already asked a teammate to join us; they'll be with you shortly.";
      }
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
  let lastNarration = '';
  let anyVerified = false;
  let lastFailure = '';
  let failures = 0;
  for (let step = 0; step < MAX_BROWSER_STEPS; step++) {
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

  if (anyVerified) return lastNarration || "Here's what that looks like.";
  return `I wasn't able to do that on screen (${lastFailure || 'I could not find the right control'}). Would you like me to describe it instead?`;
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

// ---- Handoff state (Phase 3 hooks: Dev A calls these from LiveKit participant events / STT) ----

/** A human joined the call: the agent stays present but quiet. */
export async function onHumanJoined(sessionId: string): Promise<void> {
  setSessionStatusQuiet(sessionId, true, getQuietEscalationId(sessionId) ?? undefined);
}

/** The human left or the escalation was resolved: resume with a one-line recap. */
export async function onEscalationResolved(sessionId: string): Promise<string | null> {
  if (!isQuiet(sessionId)) return null;
  setSessionStatusQuiet(sessionId, false);
  await setStatus(sessionId, 'IN_PROGRESS');
  let recap = "Thanks, let's continue.";
  try {
    const lines = (await listMessages(sessionId)).slice(-10).map((m) => `${m.speaker}: ${m.text}`).join('\n');
    const out = await groqJson<{ recap?: string }>([
      { role: 'system', content: RECAP_SYSTEM },
      { role: 'user', content: `<prospect>${lines}</prospect>` },
    ]);
    if (out.recap?.trim()) recap = out.recap.trim();
  } catch {
    /* keep the default recap */
  }
  await agentSay(sessionId, `${recap} Let's carry on with the demo.`);
  await idleIfSilent(sessionId);
  return recap;
}

/**
 * A teammate spoke. If it contains the cue ("MetaMate, continue") and the agent is quiet, resume.
 * Returns true if the agent resumed.
 */
export async function handleHumanUtterance(sessionId: string, text: string, teamMemberId: string | null, name: string | null): Promise<boolean> {
  await recordUtterance(sessionId, 'HUMAN', text.trim().slice(0, 1000), name, teamMemberId ?? undefined);
  if (isQuiet(sessionId) && CONTINUE_CUE.test(text)) {
    // The spoken hand-back closes the escalation too, so every screen shows the same state.
    const escalationId = getQuietEscalationId(sessionId);
    if (escalationId) {
      await resolveEscalation(escalationId).catch((error: unknown) =>
        logger.warn('Could not resolve escalation on spoken hand-back', { sessionId, error: error instanceof Error ? error.message : String(error) }),
      );
    }
    await onEscalationResolved(sessionId);
    return true;
  }
  return false;
}

async function cleanupResources(sessionId: string, roomName?: string): Promise<void> {
  await stopScreenShare(sessionId).catch(() => undefined);
  if (roomName) await disconnectAgent(roomName).catch(() => undefined);
  await stopBrowserSession(sessionId).catch(() => undefined);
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
