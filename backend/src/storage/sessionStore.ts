import { and, desc, eq } from 'drizzle-orm';
import type { SessionStatus } from '@metamate/shared';
import { db } from './database.js';
import { demoSessions, prospects, type DemoSessionRow, type NewDemoSessionRow, type NewProspectRow, type ProspectRow } from './schema.js';

/** Demo session persistence (Dev A). Returns raw rows; map to DTOs in demoSessionService. */

/** Creates the prospect and its session atomically (both or neither). */
export async function insertSessionWithProspect(
  prospectValues: NewProspectRow,
  sessionValues: Omit<NewDemoSessionRow, 'prospectId'>,
): Promise<{ prospect: ProspectRow; session: DemoSessionRow }> {
  return db.transaction(async (tx) => {
    const [prospect] = await tx.insert(prospects).values(prospectValues).returning();
    if (!prospect) throw new Error('Prospect insert returned no row');
    const [session] = await tx
      .insert(demoSessions)
      .values({ ...sessionValues, prospectId: prospect.id })
      .returning();
    if (!session) throw new Error('Demo session insert returned no row');
    return { prospect, session };
  });
}

export async function findSessionById(id: string): Promise<DemoSessionRow | null> {
  const [row] = await db.select().from(demoSessions).where(eq(demoSessions.id, id)).limit(1);
  return row ?? null;
}

export type SessionStatusExtra = Partial<Pick<NewDemoSessionRow, 'failureReason' | 'startedAt' | 'endedAt'>>;

/**
 * Compare-and-set status change: only applies if the row is still in `from`.
 * Returns the updated row, or null if the status changed concurrently (or the row is gone).
 * Callers validate the transition with canTransitionSessionStatus first.
 */
export async function updateSessionStatusIf(
  id: string,
  from: SessionStatus,
  to: SessionStatus,
  extra: SessionStatusExtra = {},
): Promise<DemoSessionRow | null> {
  const [row] = await db
    .update(demoSessions)
    .set({ status: to, ...extra })
    .where(and(eq(demoSessions.id, id), eq(demoSessions.status, from)))
    .returning();
  return row ?? null;
}

/** Newest sessions first (operator dashboard). */
export async function listRecentSessions(limit: number): Promise<DemoSessionRow[]> {
  return db.select().from(demoSessions).orderBy(desc(demoSessions.createdAt)).limit(limit);
}
