import { z } from 'zod';
import { WS_EVENTS, type DemoAnalytics } from '@metamate/shared';
import { geminiJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { ANALYTICS_SYSTEM } from '../prompts/prompts.js';
import { getAnalytics, upsertAnalytics } from '../storage/analyticsStore.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import { listEscalationsForSession } from '../storage/escalationStore.js';
import type { DemoAnalyticsRow } from '../storage/schema.js';
import { emitSessionEvent } from './sessionHooks.js';

const reportSchema = z.object({
  questionsAsked: z.array(z.string()).default([]),
  featuresDemonstrated: z.array(z.string()).default([]),
  unansweredQuestions: z.array(z.string()).default([]),
  productFeedback: z.array(z.string()).default([]),
  summary: z.string().default(''),
  outcome: z.string().nullable().default(null),
});

export function toDto(row: DemoAnalyticsRow): DemoAnalytics {
  return { ...row, generatedAt: row.generatedAt.toISOString() };
}

export async function generateAnalytics(sessionId: string): Promise<DemoAnalytics> {
  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  await emitSessionEvent(sessionId, WS_EVENTS.ANALYTICS_GENERATING);

  const [messages, escalations] = await Promise.all([listMessages(sessionId), listEscalationsForSession(sessionId)]);
  const transcript = messages.map((m) => `${m.speaker}: ${m.text}`).join('\n').slice(0, 20_000);
  const report = reportSchema.parse(
    await geminiJson<unknown>({
      system: ANALYTICS_SYSTEM,
      prompt: `Product: ${ctx.product.name}\nEscalations: ${escalations.map((e) => `${e.category}: ${e.question}`).join(' | ') || 'none'}\n<prospect>\n${transcript || '(empty transcript)'}\n</prospect>`,
    }),
  );

  const start = ctx.session.startedAt ?? ctx.session.createdAt;
  const end = ctx.session.endedAt ?? new Date();
  const saved = await upsertAnalytics({
    sessionId,
    durationSeconds: Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)),
    escalationCount: escalations.length,
    ...report,
  });
  await emitSessionEvent(sessionId, WS_EVENTS.ANALYTICS_READY);
  return toDto(saved);
}

export async function getSessionAnalytics(sessionId: string): Promise<DemoAnalytics | null> {
  const row = await getAnalytics(sessionId);
  return row ? toDto(row) : null;
}
