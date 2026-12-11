import { desc, eq, sql } from 'drizzle-orm';
import { db } from './database.js';
import { demoSessions, prospects, type NewProspectRow, type ProspectRow } from './schema.js';

/** Prospect persistence (Dev A). Prospects are created together with their session in sessionStore. */
export async function findProspectById(id: string): Promise<ProspectRow | null> {
  const [row] = await db.select().from(prospects).where(eq(prospects.id, id)).limit(1);
  return row ?? null;
}

/** All prospects with their sessions' timing, for the Admin client directory (grouped by email in the service). */
export async function listProspectsWithSessions(): Promise<
  Array<{ prospect: ProspectRow; session: { scheduledFor: Date | null; startedAt: Date | null; status: string } | null }>
> {
  // Flat columns: Drizzle collapses a nested left-joined object to null when some of its fields are null.
  const rows = await db
    .select({
      prospect: prospects,
      sessionId: demoSessions.id,
      scheduledFor: demoSessions.scheduledFor,
      startedAt: demoSessions.startedAt,
      status: demoSessions.status,
    })
    .from(prospects)
    .leftJoin(demoSessions, eq(demoSessions.prospectId, prospects.id))
    .orderBy(desc(prospects.createdAt));
  return rows.map((r) => ({
    prospect: r.prospect,
    session: r.sessionId ? { scheduledFor: r.scheduledFor, startedAt: r.startedAt, status: r.status ?? 'CREATED' } : null,
  }));
}

export async function findProspectByEmail(email: string): Promise<ProspectRow | null> {
  const [row] = await db
    .select()
    .from(prospects)
    .where(sql`lower(${prospects.email}) = ${email.trim().toLowerCase()}`)
    .limit(1);
  return row ?? null;
}

export async function insertProspect(values: NewProspectRow): Promise<ProspectRow> {
  const [row] = await db.insert(prospects).values(values).returning();
  if (!row) throw new Error('Prospect insert returned no row');
  return row;
}
