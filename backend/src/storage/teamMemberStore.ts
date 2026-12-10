import { asc, eq } from 'drizzle-orm';
import { db } from './database.js';
import { teamMembers, type TeamMemberRow } from './schema.js';

/** Team member reads (Dev A). */
export async function findTeamMemberById(id: string): Promise<TeamMemberRow | null> {
  const [row] = await db.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
  return row ?? null;
}

export async function findFirstTeamMember(): Promise<TeamMemberRow | null> {
  const [row] = await db.select().from(teamMembers).orderBy(asc(teamMembers.createdAt)).limit(1);
  return row ?? null;
}
