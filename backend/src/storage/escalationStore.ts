import { and, desc, eq, inArray } from 'drizzle-orm';
import type { EscalationStatus } from '@metamate/shared';
import { db } from './database.js';
import {
  demoSessions,
  escalations,
  teamMembers,
  type EscalationRow,
  type NewEscalationRow,
  type TeamMemberRow,
} from './schema.js';

export async function createEscalation(row: NewEscalationRow): Promise<EscalationRow> {
  const [created] = await db.insert(escalations).values(row).returning();
  if (!created) throw new Error('Failed to insert escalation');
  return created;
}

export async function getEscalation(id: string): Promise<EscalationRow | undefined> {
  const [row] = await db.select().from(escalations).where(eq(escalations.id, id));
  return row;
}

export async function listEscalationsForSession(sessionId: string): Promise<EscalationRow[]> {
  return db.select().from(escalations).where(eq(escalations.sessionId, sessionId)).orderBy(desc(escalations.createdAt));
}

/** Statuses in which the assigned expert may (re)join: waiting for them, in the call, or a late arrival. */
const JOINABLE_STATUSES: readonly EscalationStatus[] = ['ASSIGNED', 'ACCEPTED', 'UNAVAILABLE'];

/**
 * The hand-off this team member may join: the session's NEWEST escalation, if it is assigned to them and
 * not resolved. UNAVAILABLE is included so an expert who arrives after the join timeout (invitation still
 * valid) can still come in; the handoff coordinator decides whether that becomes a late handoff.
 */
export async function findJoinableEscalationForMember(sessionId: string, teamMemberId: string): Promise<EscalationRow | undefined> {
  const [latest] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.sessionId, sessionId))
    .orderBy(desc(escalations.createdAt))
    .limit(1);
  return latest && latest.assignedTeamMemberId === teamMemberId && JOINABLE_STATUSES.includes(latest.status) ? latest : undefined;
}

/** Every in-progress hand-off with an assignee (for the operator's invitation console). */
export async function listAssignedActiveEscalations(): Promise<EscalationRow[]> {
  return db
    .select()
    .from(escalations)
    .where(inArray(escalations.status, ['ASSIGNED', 'ACCEPTED']))
    .orderBy(desc(escalations.createdAt));
}

type EscalationPatch = { status: EscalationStatus; assignedTeamMemberId?: string | null; acceptedAt?: Date; resolvedAt?: Date };

export async function updateEscalation(id: string, patch: EscalationPatch): Promise<EscalationRow | undefined> {
  const [row] = await db.update(escalations).set(patch).where(eq(escalations.id, id)).returning();
  return row;
}

/**
 * Compare-and-set: applies the patch only while the escalation is in one of `from`.
 * Returns undefined when it was not (someone else changed it first), so a transition happens once.
 */
export async function updateEscalationIf(
  id: string,
  from: readonly EscalationStatus[],
  patch: EscalationPatch,
): Promise<EscalationRow | undefined> {
  const [row] = await db
    .update(escalations)
    .set(patch)
    .where(and(eq(escalations.id, id), inArray(escalations.status, [...from])))
    .returning();
  return row;
}

export async function listTeamMembers(): Promise<TeamMemberRow[]> {
  return db.select().from(teamMembers);
}

/** Narrow write used when an escalation is assigned/accepted. */
export async function setSessionAssignee(sessionId: string, teamMemberId: string | null): Promise<void> {
  await db.update(demoSessions).set({ assignedTeamMemberId: teamMemberId }).where(eq(demoSessions.id, sessionId));
}

export async function setSessionCalendarEvent(sessionId: string, eventId: string): Promise<void> {
  await db.update(demoSessions).set({ calendarEventId: eventId }).where(eq(demoSessions.id, sessionId));
}

export async function listEscalationsForSessions(sessionIds: string[]): Promise<EscalationRow[]> {
  if (sessionIds.length === 0) return [];
  return db.select().from(escalations).where(inArray(escalations.sessionId, sessionIds)).orderBy(desc(escalations.createdAt));
}

/** Handoffs that still need this person: assigned to them and not yet resolved. */
export async function listOpenEscalationsForAssignee(teamMemberId: string): Promise<EscalationRow[]> {
  return db
    .select()
    .from(escalations)
    .where(and(eq(escalations.assignedTeamMemberId, teamMemberId), inArray(escalations.status, ['ASSIGNED', 'ACCEPTED'])))
    .orderBy(desc(escalations.createdAt));
}
