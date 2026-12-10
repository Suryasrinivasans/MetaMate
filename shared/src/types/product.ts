export const PRODUCT_LEARNING_STATUSES = ['NOT_STARTED', 'LEARNING', 'COMPLETED', 'FAILED'] as const;
export type ProductLearningStatus = (typeof PRODUCT_LEARNING_STATUSES)[number];

/**
 * Public product model returned to the frontend.
 * Test login credentials are intentionally NOT part of this type;
 * they stay backend-only. `hasTestCredentials` tells the UI whether they are set.
 */
export interface Product {
  id: string;
  name: string;
  url: string;
  description: string;
  /** Domains the demo browser may navigate to (the product URL's domain is always allowed). */
  allowedDomains: string[];
  demoInstructions: string | null;
  learningStatus: ProductLearningStatus;
  /** ISO-8601 timestamp of the last successful learning run; null = never learned. */
  lastLearnedAt: string | null;
  hasTestCredentials: boolean;
  /** ISO-8601 timestamps */
  createdAt: string;
  updatedAt: string;
}

export const KNOWLEDGE_KINDS = ['FEATURE', 'WORKFLOW', 'PAGE', 'FAQ', 'NOTE'] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

export const KNOWLEDGE_SOURCES = ['MANUAL', 'LEARNED'] as const;
export type KnowledgeSource = (typeof KNOWLEDGE_SOURCES)[number];

/** One piece of product knowledge: a feature, a demo workflow, a page summary, an FAQ, etc. */
export interface ProductKnowledge {
  id: string;
  productId: string;
  kind: KnowledgeKind;
  source: KnowledgeSource;
  title: string;
  content: string;
  /** Page where this knowledge applies, if any. */
  pageUrl: string | null;
  /** Free-form structured data, e.g. workflow steps or selectors. */
  metadata: Record<string, unknown>;
  /** ISO-8601 timestamp */
  createdAt: string;
}
