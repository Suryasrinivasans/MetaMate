import { eq } from 'drizzle-orm';
import { db } from './database.js';
import { prospects, type ProspectRow } from './schema.js';

/** Prospect persistence (Dev A). Prospects are created together with their session in sessionStore. */
export async function findProspectById(id: string): Promise<ProspectRow | null> {
  const [row] = await db.select().from(prospects).where(eq(prospects.id, id)).limit(1);
  return row ?? null;
}
