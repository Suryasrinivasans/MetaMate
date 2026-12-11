import type { CreateProductRequest, CreateProductResponse, Product, ProductKnowledge, UpdateProductRequest } from '@metamate/shared'
import { apiRequest, type ApiResult } from './apiClient'

/** Product management API (backend: /api/products). Admin operations; local development only for now. */

export async function listProducts(signal?: AbortSignal): Promise<Product[]> {
  return (await apiRequest<Product[]>('/products', { signal })).data
}

export async function getProduct(productId: string, signal?: AbortSignal): Promise<Product> {
  return (await apiRequest<Product>(`/products/${encodeURIComponent(productId)}`, { signal })).data
}

/** 201 = new product; 200 = existing product reused (`data.reusedExisting`). */
export function createProduct(request: CreateProductRequest): Promise<ApiResult<CreateProductResponse>> {
  return apiRequest<CreateProductResponse>('/products', { method: 'POST', body: request })
}

export async function updateProduct(productId: string, request: UpdateProductRequest): Promise<Product> {
  return (await apiRequest<Product>(`/products/${encodeURIComponent(productId)}`, { method: 'PATCH', body: request })).data
}

export interface LearningStatus {
  learningStatus: Product['learningStatus']
  lastLearnedAt: string | null
  knowledgeCount: number
  /** True when the last run skipped pages the AI could not analyse. */
  partial: boolean
}

/** Starts learning in the background (202), or reports reuse of fresh knowledge (200). */
export async function learnProduct(productId: string, force = false): Promise<{ started: true } | { reused: boolean; items: number }> {
  return (await apiRequest<{ started: true } | { reused: boolean; items: number }>(`/products/${encodeURIComponent(productId)}/learn`, { method: 'POST', body: { force }, timeoutMs: 30_000 })).data
}

export async function getLearningStatus(productId: string, signal?: AbortSignal): Promise<LearningStatus> {
  return (await apiRequest<LearningStatus>(`/products/${encodeURIComponent(productId)}/knowledge/status`, { signal })).data
}

export async function listKnowledge(productId: string, signal?: AbortSignal): Promise<ProductKnowledge[]> {
  return (await apiRequest<ProductKnowledge[]>(`/products/${encodeURIComponent(productId)}/knowledge`, { signal })).data
}
