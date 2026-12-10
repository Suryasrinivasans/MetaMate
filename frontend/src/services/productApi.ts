import type { CreateProductRequest, CreateProductResponse, Product, UpdateProductRequest } from '@metamate/shared'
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
