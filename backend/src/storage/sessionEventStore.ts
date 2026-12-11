import { asc, eq } from 'drizzle-orm';
import { db } from './database.js';
import type { SessionStatus } from '@metamate/shared';
import { demoSessions, sessionEvents, type SessionEventRow } from './schema.js';

export async function recordEvent(
  sessionId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(sessionEvents).values({ sessionId, eventType, metadata });
}

export async function listEvents(sessionId: string): Promise<SessionEventRow[]> {
  return db.select().from(sessionEvents).where(eq(sessionEvents.sessionId, sessionId)).orderBy(asc(sessionEvents.createdAt));
}

/** Narrow status write for the orchestrator's lifecycle transitions (Dev A's service may wrap this later). */
export async function updateSessionStatus(
  sessionId: string,
  status: SessionStatus,
  extra: { failureReason?: string; startedAt?: Date; endedAt?: Date } = {},
): Promise<void> {
  await db.update(demoSessions).set({ status, ...extra }).where(eq(demoSessions.id, sessionId));
}

/** Every event of one type across sessions, oldest first (e.g. 'prospect:feedback' for the overview). */
export async function listEventsOfType(eventType: string): Promise<SessionEventRow[]> {
  return db.select().from(sessionEvents).where(eq(sessionEvents.eventType, eventType)).orderBy(asc(sessionEvents.createdAt));
}
