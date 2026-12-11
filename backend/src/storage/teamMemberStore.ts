import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { AvailabilityStatus, TeamMemberRole } from '@metamate/shared';
import { db } from './database.js';
import { teamMembers, type NewTeamMemberRow, type TeamMemberRow } from './schema.js';

/** Team member persistence. */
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

/** Case-insensitive email match (emails are stored as entered). */
export async function findTeamMemberByEmail(email: string): Promise<TeamMemberRow | null> {
  const [row] = await db
    .select()
    .from(teamMembers)
    .where(sql`lower(${teamMembers.email}) = ${email.trim().toLowerCase()}`)
    .limit(1);
  return row ?? null;
}

export async function listTeamMembers(): Promise<TeamMemberRow[]> {
  return db.select().from(teamMembers).orderBy(asc(teamMembers.name));
}

export async function updateTeamMember(
  id: string,
  patch: Partial<Pick<NewTeamMemberRow, 'name' | 'email' | 'role' | 'availabilityStatus'>>,
): Promise<TeamMemberRow | null> {
  const [row] = await db.update(teamMembers).set(patch).where(eq(teamMembers.id, id)).returning();
  return row ?? null;
}

/** Sessions, escalations and transcript lines keep their history (FKs are ON DELETE SET NULL). */
export async function deleteTeamMember(id: string): Promise<boolean> {
  const rows = await db.delete(teamMembers).where(eq(teamMembers.id, id)).returning({ id: teamMembers.id });
  return rows.length > 0;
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
