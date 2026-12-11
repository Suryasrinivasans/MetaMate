import { and, eq, inArray, lt } from 'drizzle-orm';
import { SESSION_STATUSES, isTerminalSessionStatus } from '@metamate/shared';
import { db } from './database.js';
import { demoSessions, products, type DemoSessionRow, type ProductRow } from './schema.js';

const NON_TERMINAL = SESSION_STATUSES.filter((status) => !isTerminalSessionStatus(status));

/** Read-only queries for the stale-session recovery script (Dev B). Writes go through Dev A's lifecycle. */
export async function listNonTerminalSessionsOlderThan(cutoff: Date): Promise<DemoSessionRow[]> {
  return db
    .select()
    .from(demoSessions)
    .where(and(inArray(demoSessions.status, NON_TERMINAL), lt(demoSessions.updatedAt, cutoff)));
}

export async function listProductsLearning(): Promise<ProductRow[]> {
  return db.select().from(products).where(eq(products.learningStatus, 'LEARNING'));
}
