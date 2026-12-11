import { z } from 'zod';
import type { DemoAnalytics } from '@metamate/shared';
import { geminiJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { ANALYTICS_SYSTEM } from '../prompts/prompts.js';
import { getAnalytics, upsertAnalytics } from '../storage/analyticsStore.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import { listEscalationsForSession } from '../storage/escalationStore.js';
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

type Report = z.infer<typeof reportSchema>;

/** Shown when the AI report could not be produced; the metrics around it are still real. */
export const ANALYTICS_FALLBACK_SUMMARY = 'AI summary unavailable: only the recorded metrics are shown.';

/** Deterministic report from stored data only (no LLM), used when the AI report fails. */
export function fallbackReport(escalations: { status: string; question: string }[]): Report {
  return {
    questionsAsked: [],
    featuresDemonstrated: [],
    unansweredQuestions: escalations.filter((e) => e.status === 'UNAVAILABLE').map((e) => e.question),
    productFeedback: [],
    summary: ANALYTICS_FALLBACK_SUMMARY,
    outcome: null,
  };
}

export function toDto(row: DemoAnalyticsRow): DemoAnalytics {
  return { ...row, generatedAt: row.generatedAt.toISOString() };
}

export async function generateAnalytics(sessionId: string): Promise<DemoAnalytics> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  await publish(sessionId, 'analytics:generating', {});

  const [messages, escalations] = await Promise.all([listMessages(sessionId), listEscalationsForSession(sessionId)]);
  const transcript = messages.map((m) => `${m.speaker}: ${m.text}`).join('\n').slice(0, 20_000);
  let report: Report;
  try {
    report = reportSchema.parse(
      await geminiJson<unknown>({
        system: ANALYTICS_SYSTEM,
        prompt: `Product: ${ctx.product.name}\nEscalations: ${escalations.map((e) => `${e.category}: ${e.question}`).join(' | ') || 'none'}\n<prospect>\n${transcript || '(empty transcript)'}\n</prospect>`,
      }),
    );
  } catch (error) {
    // Never replace an earlier AI report with the fallback.
    const prior = await getAnalytics(sessionId);
    if (prior && prior.summary !== ANALYTICS_FALLBACK_SUMMARY) throw error;
    logger.warn('AI analytics failed; saving recorded metrics only', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    report = fallbackReport(escalations);
  }

  const start = ctx.session.startedAt ?? ctx.session.createdAt;
  const end = ctx.session.endedAt ?? new Date();
  const saved = await upsertAnalytics({
    sessionId,
    durationSeconds: Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)),
    escalationCount: escalations.length,
    ...report,
  });
  const dto = toDto(saved);
  await publish(sessionId, 'analytics:ready', { analytics: dto });
  return dto;
}

export async function getSessionAnalytics(sessionId: string): Promise<DemoAnalytics | null> {
  const row = await getAnalytics(sessionId);
  return row ? toDto(row) : null;
}
