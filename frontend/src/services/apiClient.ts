import type { ApiResponse, HealthStatus } from '@metamate/shared'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api'

/** Error thrown for any failed API call, carrying the backend error code when available. */
export class ApiClientError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
  }
}

/**
 * Central request helper: every backend call goes through here so base URL,
 * headers, JSON parsing and error handling stay consistent.
 * Returns the unwrapped `data` of a successful response.
 */
export async function apiRequest<TData>(path: string, init: RequestInit = {}): Promise<TData> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
    })
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 'Cannot reach the MetaMate server. Is the backend running?')
  }

  let body: ApiResponse<TData>
  try {
    body = (await response.json()) as ApiResponse<TData>
  } catch {
    throw new ApiClientError('INVALID_RESPONSE', 'The server returned an unexpected response.', response.status)
  }

  if (!body.success) {
    throw new ApiClientError(body.error.code, body.error.message, response.status)
  }
  return body.data
}

export function getHealth(): Promise<HealthStatus> {
  return apiRequest<HealthStatus>('/health')
}
