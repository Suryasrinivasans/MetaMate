import { asc, eq, sql } from 'drizzle-orm';
import { db } from './database.js';
import { teamMembers, type NewTeamMemberRow, type TeamMemberRow } from './schema.js';

/** Team member persistence. */
export async function findTeamMemberById(id: string): Promise<TeamMemberRow | null> {
  const [row] = await db.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
  return row ?? null;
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

export async function insertTeamMember(values: NewTeamMemberRow): Promise<TeamMemberRow> {
  const [row] = await db.insert(teamMembers).values(values).returning();
  if (!row) throw new Error('Team member insert returned no row');
  return row;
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
