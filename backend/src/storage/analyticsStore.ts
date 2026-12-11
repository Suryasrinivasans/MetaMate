import { eq } from 'drizzle-orm';
import { db } from './database.js';
import { demoAnalytics, type DemoAnalyticsRow, type NewDemoAnalyticsRow } from './schema.js';

export async function getAnalytics(sessionId: string): Promise<DemoAnalyticsRow | undefined> {
  const [row] = await db.select().from(demoAnalytics).where(eq(demoAnalytics.sessionId, sessionId));
  return row;
}

export async function upsertAnalytics(row: NewDemoAnalyticsRow): Promise<DemoAnalyticsRow> {
  const [saved] = await db
    .insert(demoAnalytics)
    .values(row)
    .onConflictDoUpdate({ target: demoAnalytics.sessionId, set: { ...row, generatedAt: new Date() } })
    .returning();
  if (!saved) throw new Error('Failed to save analytics');
  return saved;
}

export async function listAllAnalytics(): Promise<DemoAnalyticsRow[]> {
  return db.select().from(demoAnalytics);
}
