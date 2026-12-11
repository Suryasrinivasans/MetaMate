import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { ACTIVE_ESCALATION_STATUSES, type EscalationStatus } from '@metamate/shared';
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

/** The session's in-progress hand-off (REQUESTED / ASSIGNED / ACCEPTED), newest first. */
export async function findActiveEscalationForSession(sessionId: string): Promise<EscalationRow | undefined> {
  const [row] = await db
    .select()
    .from(escalations)
    .where(and(eq(escalations.sessionId, sessionId), inArray(escalations.status, [...ACTIVE_ESCALATION_STATUSES])))
    .orderBy(desc(escalations.createdAt))
    .limit(1);
  return row;
}

/** The in-progress hand-off of this session that is assigned to this team member, if any. */
export async function findActiveEscalationForMember(sessionId: string, teamMemberId: string): Promise<EscalationRow | undefined> {
  const [row] = await db
    .select()
    .from(escalations)
    .where(
      and(
        eq(escalations.sessionId, sessionId),
        eq(escalations.assignedTeamMemberId, teamMemberId),
        inArray(escalations.status, [...ACTIVE_ESCALATION_STATUSES]),
      ),
    )
    .orderBy(desc(escalations.createdAt))
    .limit(1);
  return row;
}

/** Every in-progress hand-off with an assignee (for the operator's invitation console). */
export async function listAssignedActiveEscalations(): Promise<EscalationRow[]> {
  return db
    .select()
    .from(escalations)
    .where(inArray(escalations.status, ['ASSIGNED', 'ACCEPTED']))
    .orderBy(desc(escalations.createdAt));
}

/** ASSIGNED escalations created before `before` (not accepted in time). */
export async function listUnacceptedEscalationsBefore(before: Date): Promise<EscalationRow[]> {
  return db
    .select()
    .from(escalations)
    .where(and(eq(escalations.status, 'ASSIGNED'), lt(escalations.createdAt, before)));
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
export async function updateEscalationIfStatus(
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
