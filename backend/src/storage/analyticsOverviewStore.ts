import { desc, eq, inArray } from 'drizzle-orm';
import { db } from './database.js';
import {
  demoAnalytics,
  demoSessions,
  escalations,
  products,
  prospects,
  type DemoAnalyticsRow,
  type DemoSessionRow,
  type EscalationRow,
} from './schema.js';

/** Read-only queries for the operator analytics overview (Dev A). Bounded: newest sessions first. */

export interface SessionOverviewRow {
  session: DemoSessionRow;
  productName: string;
  prospectName: string;
  prospectEmail: string;
  prospectCompany: string | null;
}

export async function listSessionOverviewRows(limit: number): Promise<SessionOverviewRow[]> {
  const rows = await db
    .select({
      session: demoSessions,
      productName: products.name,
      prospectName: prospects.name,
      prospectEmail: prospects.email,
      prospectCompany: prospects.company,
    })
    .from(demoSessions)
    .innerJoin(products, eq(products.id, demoSessions.productId))
    .innerJoin(prospects, eq(prospects.id, demoSessions.prospectId))
    .orderBy(desc(demoSessions.createdAt))
    .limit(limit);
  return rows;
}

export async function listEscalationsForSessions(sessionIds: string[]): Promise<EscalationRow[]> {
  if (sessionIds.length === 0) return [];
  return db.select().from(escalations).where(inArray(escalations.sessionId, sessionIds)).orderBy(desc(escalations.createdAt));
}

export async function listAnalyticsForSessions(sessionIds: string[]): Promise<DemoAnalyticsRow[]> {
  if (sessionIds.length === 0) return [];
  return db.select().from(demoAnalytics).where(inArray(demoAnalytics.sessionId, sessionIds));
}
