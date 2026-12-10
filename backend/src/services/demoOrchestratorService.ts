import { z } from 'zod';
import { WS_EVENTS } from '@metamate/shared';
import { groqJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { BROWSER_PLANNER_SYSTEM } from '../prompts/prompts.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { decryptProductPassword } from './credentialAccess.js';
import { logger } from '../utils/logger.js';
import {
  buildAllowedHosts,
  closeBrowser,
  hasBrowser,
  login,
  navigate,
  observe,
  openBrowser,
  performAction,
  type BrowserAction,
} from './browserAutomationService.js';
import { agentSay, decide } from './conversationService.js';
import { generateAnalytics } from './analyticsService.js';
import { escalate } from './escalationService.js';
import { learnProduct } from './productLearningService.js';
import { emitSessionEvent, setStatus } from './sessionHooks.js';
import { findNextSlots, scheduleMeeting } from './teamAvailabilityService.js';
import { setSessionCalendarEvent } from '../storage/escalationStore.js';

const MAX_BROWSER_STEPS = 5;

const plannerSchema = z.object({
  action: z.enum(['click', 'type', 'navigate', 'scroll', 'done']).catch('done'),
  index: z.number().nullable().default(null),
  text: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  narration: z.string().default(''),
  done: z.boolean().default(false),
});

/** Starts the demo: learns the product if needed, opens the browser, logs in, lands on the product. */
export async function startDemo(sessionId: string): Promise<{ liveUrl: string | undefined }> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  const { product, prospect } = ctx;

  try {
    await setStatus(sessionId, 'INITIALIZING');
    await emitSessionEvent(sessionId, WS_EVENTS.SESSION_INITIALIZING);

    // Reuses stored knowledge when the product was already learned.
    await learnProduct(product.id).catch((error: unknown) => {
      if (error instanceof AppError && error.code === 'LEARNING_IN_PROGRESS') return;
      // Demo can proceed without knowledge, but the agent will escalate unknowns. Logged by the learner.
      logger.warn('Continuing demo without fresh product knowledge', { sessionId });
    });

    const { liveUrl } = await openBrowser(sessionId, buildAllowedHosts(product.url, product.allowedDomains));
    await navigate(sessionId, product.url);
    if (product.testUsername && product.testPasswordEncrypted) {
      const ok = await login(sessionId, product.testUsername, decryptProductPassword(product.id, product.testPasswordEncrypted));
      await emitSessionEvent(sessionId, WS_EVENTS.BROWSER_ACTION_COMPLETED, { action: 'login', success: ok });
    }
    await emitSessionEvent(sessionId, WS_EVENTS.BROWSER_READY);
    await setStatus(sessionId, 'IN_PROGRESS', { startedAt: new Date() });
    await emitSessionEvent(sessionId, WS_EVENTS.SESSION_STARTED);
    await agentSay(sessionId, `Hi ${prospect.name}, I'm MetaMate. I'll walk you through ${product.name}. What would you like to see first?`);
    return { liveUrl };
  } catch (error) {
    await closeBrowser(sessionId);
    await setStatus(sessionId, 'FAILED', { failureReason: error instanceof AppError ? error.code : 'DEMO_START_FAILED' }).catch(() => undefined);
    await emitSessionEvent(sessionId, WS_EVENTS.SESSION_ERROR, { code: error instanceof AppError ? error.code : 'DEMO_START_FAILED' });
    throw error;
  }
}

/** Handles one prospect utterance end to end and returns what the agent said. */
export async function handleProspectMessage(sessionId: string, text: string): Promise<{ reply: string; intent: string }> {
  const currentPage = hasBrowser(sessionId) ? (await observe(sessionId).then((o) => `${o.title} (${o.url})`).catch(() => 'unknown')) : 'no browser open';
  let decision;
  try {
    decision = await decide(sessionId, text, currentPage);
  } catch (error) {
    if (!(error instanceof AppError) || !error.code.startsWith('AI_')) throw error;
    // AI provider hiccup: keep the call alive instead of failing the request.
    const apology = "Sorry, I lost my train of thought for a second. Could you say that again?";
    await agentSay(sessionId, apology);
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
  await emitSessionEvent(sessionId, WS_EVENTS.AGENT_IDLE);
  return { reply, intent: decision.intent };
}

/** Iterative plan-act loop. Planner output is validated and mapped onto whitelisted actions only. */
async function pursueBrowserGoal(sessionId: string, goal: string): Promise<string> {
  let last = '';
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
    if (plan.narration) last = plan.narration;
    if (plan.done || plan.action === 'done') break;

    const action = toAction(plan);
    if (!action) break;
    await emitSessionEvent(sessionId, WS_EVENTS.BROWSER_NAVIGATING, { action: action.type });
    try {
      await performAction(sessionId, action);
      await emitSessionEvent(sessionId, WS_EVENTS.BROWSER_ACTION_COMPLETED, { action: action.type });
    } catch (error) {
      await emitSessionEvent(sessionId, WS_EVENTS.BROWSER_ERROR, { action: action.type });
      logger.warn('Browser action failed', { sessionId, action: action.type, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
      return "I had trouble doing that on screen, so let me describe it instead. Could you tell me a bit more about what you'd like to see?";
    }
  }
  return last || "Here's what that looks like.";
}

function toAction(plan: z.infer<typeof plannerSchema>): BrowserAction | null {
  switch (plan.action) {
    case 'click':
      return plan.index === null ? null : { type: 'click', index: plan.index };
    case 'type':
      return plan.index === null || plan.text === null ? null : { type: 'type', index: plan.index, text: plan.text };
    case 'navigate':
      return plan.url ? { type: 'navigate', url: plan.url } : null;
    case 'scroll':
      return { type: 'scroll', direction: 'down' };
    default:
      return null;
  }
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

export async function endDemo(sessionId: string): Promise<void> {
  await closeBrowser(sessionId);
  await setStatus(sessionId, 'COMPLETED', { endedAt: new Date() });
  await emitSessionEvent(sessionId, WS_EVENTS.SESSION_ENDED);
  // Analytics is best-effort and must not block ending the call.
  generateAnalytics(sessionId).catch((error: unknown) =>
    logger.warn('Analytics generation failed', { sessionId, error: error instanceof Error ? error.message : String(error) }),
  );
}
