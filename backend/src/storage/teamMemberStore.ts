import { asc, eq, inArray } from 'drizzle-orm';
import type { AvailabilityStatus, TeamMemberRole } from '@metamate/shared';
import { db } from './database.js';
import { teamMembers, type NewTeamMemberRow, type TeamMemberRow } from './schema.js';

/** Team member persistence (Dev A). */
export async function findTeamMemberById(id: string): Promise<TeamMemberRow | null> {
  const [row] = await db.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
  return row ?? null;
}

export async function findTeamMembersByIds(ids: readonly string[]): Promise<TeamMemberRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(teamMembers).where(inArray(teamMembers.id, [...new Set(ids)]));
}

export async function findFirstTeamMember(): Promise<TeamMemberRow | null> {
  const [row] = await db.select().from(teamMembers).orderBy(asc(teamMembers.createdAt)).limit(1);
  return row ?? null;
}

export async function listAllTeamMembers(): Promise<TeamMemberRow[]> {
  return db.select().from(teamMembers).orderBy(asc(teamMembers.name));
}

/** Members marked AVAILABLE with this role (the Phase 3 kickoff contract). */
export async function listAvailableByRole(role: TeamMemberRole): Promise<TeamMemberRow[]> {
  const rows = await db.select().from(teamMembers).where(eq(teamMembers.role, role)).orderBy(asc(teamMembers.name));
  return rows.filter((row) => row.availabilityStatus === 'AVAILABLE');
}

/** Inserts a member; returns null if the email is already used (unique constraint). */
export async function insertTeamMember(row: NewTeamMemberRow): Promise<TeamMemberRow | null> {
  const [created] = await db.insert(teamMembers).values(row).onConflictDoNothing({ target: teamMembers.email }).returning();
  return created ?? null;
}

export async function updateTeamMemberAvailability(id: string, availabilityStatus: AvailabilityStatus): Promise<TeamMemberRow | null> {
  const [row] = await db
    .update(teamMembers)
    .set({ availabilityStatus, updatedAt: new Date() })
    .where(eq(teamMembers.id, id))
    .returning();
  return row ?? null;
}
