import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { SessionStatus } from '@metamate/shared';
import { db } from './database.js';
import { demoSessions, escalations, products, prospects, type DemoSessionRow, type NewDemoSessionRow, type NewProspectRow, type ProspectRow } from './schema.js';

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

/**
 * True when the team member took part in (or is booked for) this session: its standby Support person,
 * the member it is assigned to, or the assignee of any of its escalations. Used to scope Support access.
 */
export async function isSessionParticipant(sessionId: string, teamMemberId: string): Promise<boolean> {
  const [direct] = await db
    .select({ id: demoSessions.id })
    .from(demoSessions)
    .where(
      and(
        eq(demoSessions.id, sessionId),
        or(eq(demoSessions.supportTeamMemberId, teamMemberId), eq(demoSessions.assignedTeamMemberId, teamMemberId)),
      ),
    )
    .limit(1);
  if (direct) return true;
  const [viaEscalation] = await db
    .select({ id: escalations.id })
    .from(escalations)
    .where(and(eq(escalations.sessionId, sessionId), eq(escalations.assignedTeamMemberId, teamMemberId)))
    .limit(1);
  return Boolean(viaEscalation);
}

export interface SessionListRow {
  session: DemoSessionRow;
  productName: string;
  prospect: ProspectRow;
}

/**
 * Newest demos with product and prospect. With `teamMemberId`, only sessions that person takes part in
 * (standby, assignee, or assignee of any escalation): the same rule as isSessionParticipant.
 */
export async function listSessionsWithDetails(options: { teamMemberId?: string; limit?: number } = {}): Promise<SessionListRow[]> {
  const tm = options.teamMemberId;
  const where = tm
    ? or(
        eq(demoSessions.supportTeamMemberId, tm),
        eq(demoSessions.assignedTeamMemberId, tm),
        inArray(demoSessions.id, db.select({ id: escalations.sessionId }).from(escalations).where(eq(escalations.assignedTeamMemberId, tm))),
      )
    : undefined;
  return db
    .select({ session: demoSessions, productName: products.name, prospect: prospects })
    .from(demoSessions)
    .innerJoin(products, eq(products.id, demoSessions.productId))
    .innerJoin(prospects, eq(prospects.id, demoSessions.prospectId))
    .where(where)
    .orderBy(desc(sql`coalesce(${demoSessions.scheduledFor}, ${demoSessions.createdAt})`))
    .limit(options.limit ?? 200);
}

/** Newest sessions first (operator dashboard). */
export async function listRecentSessions(limit: number): Promise<DemoSessionRow[]> {
  return db.select().from(demoSessions).orderBy(desc(demoSessions.createdAt)).limit(limit);
}
