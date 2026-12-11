import { z } from 'zod';
import { isTerminalSessionStatus, type DemoAnalytics } from '@metamate/shared';
import { geminiJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { ANALYTICS_SYSTEM } from '../prompts/prompts.js';
import { getAnalytics, upsertAnalytics } from '../storage/analyticsStore.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import { listEscalationsForSession } from '../storage/escalationStore.js';
import { listEvents } from '../storage/sessionEventStore.js';
import type { DemoAnalyticsRow } from '../storage/schema.js';
import { publish } from './sessionHooks.js';
import { logger } from '../utils/logger.js';

const reportSchema = z.object({
  questionsAsked: z.array(z.string()).default([]),
  featuresDemonstrated: z.array(z.string()).default([]),
  unansweredQuestions: z.array(z.string()).default([]),
  productFeedback: z.array(z.string()).default([]),
  summary: z.string().default(''),
  outcome: z.string().nullable().default(null),
});

export type Report = z.infer<typeof reportSchema>;

/** Shown when the AI report could not be produced; the metrics around it are still real. */
export const ANALYTICS_FALLBACK_SUMMARY = 'AI summary unavailable: only the recorded metrics are shown.';
/** Shown when the prospect never spoke: there is nothing for the AI to summarise. */
export const NO_CONVERSATION_SUMMARY = 'No conversation was recorded in this demo.';

const MAX_LISTED = 20;

/** Facts taken from stored rows only (no AI). */
export interface RecordedData {
  prospectLines: string[];
  /** Titles of pages the agent opened, from browser:action-completed events, in order. */
  pageTitles: string[];
  escalations: { status: string; question: string }[];
}

const unique = (items: string[]): string[] => [...new Set(items.map((s) => s.trim()).filter(Boolean))].slice(0, MAX_LISTED);

/**
 * The report saved for a session. Recorded facts always fill the lists; the AI report (when there is
 * one) adds the summary, outcome and feedback, and its lists win only when they are not empty.
 */
export function composeReport(data: RecordedData, ai: Report | null): Report {
  const facts = {
    questionsAsked: unique(data.prospectLines),
    featuresDemonstrated: unique(data.pageTitles),
    unansweredQuestions: unique(data.escalations.filter((e) => e.status === 'UNAVAILABLE').map((e) => e.question)),
  };
  if (!ai) {
    return {
      ...facts,
      productFeedback: [],
      summary: data.prospectLines.length === 0 ? NO_CONVERSATION_SUMMARY : ANALYTICS_FALLBACK_SUMMARY,
      outcome: null,
    };
  }
  return {
    questionsAsked: ai.questionsAsked.length ? ai.questionsAsked : facts.questionsAsked,
    featuresDemonstrated: ai.featuresDemonstrated.length ? ai.featuresDemonstrated : facts.featuresDemonstrated,
    unansweredQuestions: ai.unansweredQuestions.length ? ai.unansweredQuestions : facts.unansweredQuestions,
    productFeedback: ai.productFeedback,
    summary: ai.summary,
    outcome: ai.outcome,
  };
}

export function toDto(row: DemoAnalyticsRow): DemoAnalytics {
  return { ...row, generatedAt: row.generatedAt.toISOString() };
}

function pageTitleOf(metadata: unknown): string | null {
  const title = (metadata as { state?: { pageTitle?: unknown } } | null)?.state?.pageTitle;
  return typeof title === 'string' ? title : null;
}

async function runGeneration(sessionId: string): Promise<DemoAnalytics> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  await publish(sessionId, 'analytics:generating', {});

  const [messages, escalations, events] = await Promise.all([
    listMessages(sessionId),
    listEscalationsForSession(sessionId),
    listEvents(sessionId),
  ]);
  const data: RecordedData = {
    prospectLines: messages.filter((m) => m.speaker === 'PROSPECT').map((m) => m.text),
    pageTitles: events.filter((e) => e.eventType === 'browser:action-completed').map((e) => pageTitleOf(e.metadata)).filter((t): t is string => t !== null),
    escalations,
  };

  let ai: Report | null = null;
  // With no prospect lines there is nothing to summarise, and asking the model would invite invention.
  if (data.prospectLines.length > 0) {
    const transcript = messages.map((m) => `${m.speaker}: ${m.text}`).join('\n').slice(0, 20_000);
    try {
      ai = reportSchema.parse(
        await geminiJson<unknown>({
          system: ANALYTICS_SYSTEM,
          prompt: `Product: ${ctx.product.name}\nEscalations: ${escalations.map((e) => `${e.category}: ${e.question}`).join(' | ') || 'none'}\n<prospect>\n${transcript}\n</prospect>`,
        }),
      );
    } catch (error) {
      // Never replace an earlier AI report with the fallback.
      const prior = await getAnalytics(sessionId);
      if (prior && prior.summary !== ANALYTICS_FALLBACK_SUMMARY) throw error;
      logger.warn('AI analytics failed; saving recorded metrics only', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
  }

  const start = ctx.session.startedAt ?? ctx.session.createdAt;
  const end = ctx.session.endedAt ?? new Date();
  const saved = await upsertAnalytics({
    sessionId,
    durationSeconds: Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)),
    escalationCount: escalations.length,
    ...composeReport(data, ai),
  });
  const dto = toDto(saved);
  await publish(sessionId, 'analytics:ready', { analytics: dto });
  return dto;
}

const inFlight = new Map<string, Promise<DemoAnalytics>>();

/** Generates and saves the report. Concurrent calls for one session share a single generation. */
export function generateAnalytics(sessionId: string): Promise<DemoAnalytics> {
  const running = inFlight.get(sessionId);
  if (running) return running;
  const promise = runGeneration(sessionId).finally(() => inFlight.delete(sessionId));
  inFlight.set(sessionId, promise);
  return promise;
}

/**
 * The saved report, or null if it is not ready. For an ended session without a report (e.g. the
 * backend restarted before generating it), generation starts in the background so a later poll gets it.
 */
export async function getSessionAnalytics(sessionId: string): Promise<DemoAnalytics | null> {
  const row = await getAnalytics(sessionId);
  if (row) return toDto(row);
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  if (isTerminalSessionStatus(ctx.session.status)) {
    generateAnalytics(sessionId).catch((error: unknown) =>
      logger.warn('Analytics generation failed', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }),
    );
  }
  return null;
}
