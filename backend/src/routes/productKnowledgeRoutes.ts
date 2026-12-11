import { Router } from 'express';
import { z } from 'zod';
import { KNOWLEDGE_KINDS, type ApiSuccessResponse, type ProductKnowledge, type ProductLearningStatusResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { requireOperator } from '../middleware/operatorAuth.js';
import { addManualKnowledge, getProductById, listKnowledge } from '../storage/productKnowledgeStore.js';
import type { ProductKnowledgeRow } from '../storage/schema.js';
import { isPartialCoverage, type LearningCoverage } from '../services/productLearningService.js';

export const productKnowledgeRoutes = Router({ mergeParams: true });
productKnowledgeRoutes.use(requireOperator); // Admin sign-in or OPERATOR_API_KEY

const createSchema = z.strictObject({
  kind: z.enum(KNOWLEDGE_KINDS).default('NOTE'),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(4000),
  pageUrl: z.url().max(2048).optional(),
});

function toDto(row: ProductKnowledgeRow): ProductKnowledge {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/** Pages analysed/skipped by the last run (stored on every learned row's metadata). */
function coverageOf(rows: ProductKnowledgeRow[]): ProductLearningStatusResponse['coverage'] {
  const learned = rows.find((r) => r.source === 'LEARNED');
  const coverage = (learned?.metadata as { coverage?: LearningCoverage } | null)?.coverage;
  return coverage ? { pagesAnalysed: coverage.pagesAnalysed, pagesSkipped: coverage.pagesSkipped } : null;
}

function productId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid product id');
  return parsed.data;
}

productKnowledgeRoutes.get('/', async (req, res) => {
  const id = productId(param(req, 'productId'));
  if (!(await getProductById(id))) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  const body: ApiSuccessResponse<ProductKnowledge[]> = { success: true, data: (await listKnowledge(id)).map(toDto) };
  res.json(body);
});

/** Operator only: manual knowledge is repeated to prospects by the agent, so writes must be trusted. */
productKnowledgeRoutes.post('/', requireOperator, async (req, res) => {
  const id = productId(param(req, 'productId'));
  if (!(await getProductById(id))) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 3).join('; '));
  const row = await addManualKnowledge(id, { ...parsed.data, pageUrl: parsed.data.pageUrl ?? null });
  const body: ApiSuccessResponse<ProductKnowledge> = { success: true, data: toDto(row) };
  res.status(201).json(body);
});

productKnowledgeRoutes.get('/status', async (req, res) => {
  const id = productId(param(req, 'productId'));
  const product = await getProductById(id);
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  const rows = await listKnowledge(id);
  res.json({
    success: true,
    data: {
      learningStatus: product.learningStatus,
      lastLearnedAt: product.lastLearnedAt?.toISOString() ?? null,
      knowledgeCount: rows.length,
      /** True when the last learning run skipped pages the AI could not analyse. */
      partial: isPartialCoverage(rows),
      coverage: coverageOf(rows),
    },
  } satisfies ApiSuccessResponse<ProductLearningStatusResponse>);
});

function param(req: { params: unknown }, name: string): unknown {
  return (req.params as Record<string, unknown>)[name];
}
