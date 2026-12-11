import type {
  CreateProductRequest,
  CreateProductResponse,
  Product,
  ProductKnowledge,
  ProductLearningStatusResponse,
  StartLearningResponse,
  UpdateProductRequest,
} from '@metamate/shared'
import { apiRequest, type ApiResult } from './apiClient'
import { loadOperatorKey } from './teamMemberApi'

/**
 * Product management API (backend: /api/products). Writes and learning are operator operations: they
 * send the operator key entered on /team (required when the server sets OPERATOR_API_KEY).
 */
function operatorHeaders(): Record<string, string> | undefined {
  const key = loadOperatorKey()
  return key ? { Authorization: `Bearer ${key}` } : undefined
}

export async function listProducts(signal?: AbortSignal): Promise<Product[]> {
  return (await apiRequest<Product[]>('/products', { signal })).data
}

export async function getProduct(productId: string, signal?: AbortSignal): Promise<Product> {
  return (await apiRequest<Product>(`/products/${encodeURIComponent(productId)}`, { signal })).data
}

/** 201 = new product; 200 = existing product reused (`data.reusedExisting`). */
export function createProduct(request: CreateProductRequest): Promise<ApiResult<CreateProductResponse>> {
  return apiRequest<CreateProductResponse>('/products', { method: 'POST', body: request, headers: operatorHeaders() })
}

export async function updateProduct(productId: string, request: UpdateProductRequest): Promise<Product> {
  return (await apiRequest<Product>(`/products/${encodeURIComponent(productId)}`, { method: 'PATCH', body: request, headers: operatorHeaders() })).data
}

/**
 * Starts learning (backend: POST /api/products/:id/learn). 202 `{ started: true }` = running in the
 * background, poll getLearningStatus; 200 `{ reused: true }` = already learned. 409 LEARNING_IN_PROGRESS.
 */
export async function startLearning(productId: string, force = false): Promise<StartLearningResponse> {
  return (await apiRequest<StartLearningResponse>(`/products/${encodeURIComponent(productId)}/learn`, { method: 'POST', body: { force }, headers: operatorHeaders() })).data
}

export async function getLearningStatus(productId: string, signal?: AbortSignal): Promise<ProductLearningStatusResponse> {
  return (await apiRequest<ProductLearningStatusResponse>(`/products/${encodeURIComponent(productId)}/knowledge/status`, { signal })).data
}

/** Knowledge MetaMate holds for the product (learned + manual). */
export async function listKnowledge(productId: string, signal?: AbortSignal): Promise<ProductKnowledge[]> {
  return (await apiRequest<ProductKnowledge[]>(`/products/${encodeURIComponent(productId)}/knowledge`, { signal })).data
}
