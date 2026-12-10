import { and, asc, eq } from 'drizzle-orm';
import type { ProductLearningStatus } from '@metamate/shared';
import { db } from './database.js';
import {
  productKnowledge,
  products,
  type NewProductKnowledgeRow,
  type ProductKnowledgeRow,
  type ProductRow,
} from './schema.js';

export async function getProductById(productId: string): Promise<ProductRow | undefined> {
  const [row] = await db.select().from(products).where(eq(products.id, productId));
  return row;
}

export async function setLearningStatus(
  productId: string,
  status: ProductLearningStatus,
  learnedAt?: Date,
): Promise<void> {
  await db
    .update(products)
    .set({ learningStatus: status, ...(learnedAt ? { lastLearnedAt: learnedAt } : {}) })
    .where(eq(products.id, productId));
}

export async function listKnowledge(productId: string): Promise<ProductKnowledgeRow[]> {
  return db
    .select()
    .from(productKnowledge)
    .where(eq(productKnowledge.productId, productId))
    .orderBy(asc(productKnowledge.createdAt));
}

/** Replaces previously LEARNED rows (keeps MANUAL notes) in one transaction. */
export async function replaceLearnedKnowledge(
  productId: string,
  rows: Omit<NewProductKnowledgeRow, 'productId' | 'source'>[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(productKnowledge)
      .where(and(eq(productKnowledge.productId, productId), eq(productKnowledge.source, 'LEARNED')));
    if (rows.length > 0) {
      await tx.insert(productKnowledge).values(rows.map((r) => ({ ...r, productId, source: 'LEARNED' as const })));
    }
  });
}

export async function addManualKnowledge(
  productId: string,
  row: { kind: NewProductKnowledgeRow['kind']; title: string; content: string; pageUrl: string | null },
): Promise<ProductKnowledgeRow> {
  const [created] = await db.insert(productKnowledge).values({ ...row, productId, source: 'MANUAL' }).returning();
  if (!created) throw new Error('Failed to insert knowledge');
  return created;
}
