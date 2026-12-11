import type { ApiErrorCode, ApiResponse, HealthStatus } from '@metamate/shared'
import { clearStaffSession, getStaffToken } from './authStore'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api').replace(/\/+$/, '')
const DEFAULT_TIMEOUT_MS = 15_000

/** Client-side failures that never reach (or never come back from) the backend. */
type ClientErrorCode = 'NETWORK_ERROR' | 'TIMEOUT' | 'ABORTED' | 'INVALID_RESPONSE'

/** Error thrown for any failed API call. `code` is the backend's machine-readable code when available. */
export class ApiClientError extends Error {
  readonly code: ApiErrorCode | ClientErrorCode
  readonly status?: number

  constructor(code: ApiErrorCode | ClientErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
  }
}

export interface ApiResult<TData> {
  data: TData
  status: number
  message?: string
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  /** Serialised as JSON. Never log it: it may contain test credentials. */
  body?: unknown
  /** Cancels the request, e.g. when a page unmounts or a newer request starts. */
  signal?: AbortSignal
  timeoutMs?: number
  /** Extra headers. */
  headers?: Record<string, string>
  /**
   * Credential sent as `Authorization: Bearer`: the signed-in staff token (default), a session
   * join key (scoped prospect / teammate pages), or nothing.
   */
  auth?: 'staff' | 'none' | { joinKey: string }
}

function isApiEnvelope(value: unknown): value is ApiResponse<unknown> {
  return typeof value === 'object' && value !== null && typeof (value as { success?: unknown }).success === 'boolean'
}

/**
 * Central request helper: base URL, JSON, timeout, cancellation and error handling for
 * every backend call. Resolves with the unwrapped `data`; rejects with ApiClientError.
 * Never retries: creating products or updating credentials must not be sent twice.
 */
export async function apiRequest<TData>(path: string, options: ApiRequestOptions = {}): Promise<ApiResult<TData>> {
  const { method = 'GET', body, signal, timeoutMs = DEFAULT_TIMEOUT_MS, headers, auth = 'staff' } = options
  const bearer = auth === 'none' ? null : auth === 'staff' ? getStaffToken() : auth.joinKey

  const timeoutController = new AbortController()
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs)
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(bearer && { Authorization: `Bearer ${bearer}` }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combinedSignal,
    })
  } catch {
    if (signal?.aborted) throw new ApiClientError('ABORTED', 'Request was cancelled.')
    if (timeoutController.signal.aborted) {
      throw new ApiClientError('TIMEOUT', 'The MetaMate server took too long to respond. Please try again.')
    }
    throw new ApiClientError('NETWORK_ERROR', 'Cannot reach the MetaMate server. Check that the backend is running.')
  } finally {
    clearTimeout(timer)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(await response.text())
  } catch {
    throw new ApiClientError('INVALID_RESPONSE', `The server returned an unexpected response (HTTP ${response.status}).`, response.status)
  }
  if (!isApiEnvelope(parsed)) {
    throw new ApiClientError('INVALID_RESPONSE', `The server returned an unexpected response (HTTP ${response.status}).`, response.status)
  }

  if (!parsed.success) {
    // An expired or revoked staff sign-in: drop it so the route guard sends the user to /login.
    if (auth === 'staff' && bearer && response.status === 401) clearStaffSession()
    throw new ApiClientError(parsed.error.code, parsed.error.message, response.status)
  }
  return { data: parsed.data as TData, status: response.status, message: parsed.message }
}

export async function getHealth(signal?: AbortSignal): Promise<HealthStatus> {
  return (await apiRequest<HealthStatus>('/health', { signal })).data
}

/** True for errors caused by our own cancellation; these should be ignored by UI code. */
export function isAbortError(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === 'ABORTED'
}
