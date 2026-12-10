import type {
  CreateDemoSessionRequest,
  CreateDemoSessionResponse,
  DemoSession,
  JoinDemoSessionResponse,
} from '@metamate/shared'
import { apiRequest } from './apiClient'

/**
 * Demo session API (backend: /api/demo-sessions).
 * Join keys travel only in JSON bodies; never put them (or LiveKit tokens) in URLs or logs.
 */

const path = (sessionId: string, action = '') => `/demo-sessions/${encodeURIComponent(sessionId)}${action}`

export async function createDemoSession(request: CreateDemoSessionRequest): Promise<CreateDemoSessionResponse> {
  return (await apiRequest<CreateDemoSessionResponse>('/demo-sessions', { method: 'POST', body: request, timeoutMs: 30_000 })).data
}

export async function getDemoSession(sessionId: string, signal?: AbortSignal): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId), { signal })).data
}

/** Returns a short-lived LiveKit token for the participant named in the join key. Never store it. */
export async function joinDemoSession(sessionId: string, joinKey: string): Promise<JoinDemoSessionResponse> {
  return (await apiRequest<JoinDemoSessionResponse>(path(sessionId, '/join'), { method: 'POST', body: { joinKey }, timeoutMs: 30_000 })).data
}

/** READY -> IN_PROGRESS. Idempotent once the demo is in progress. */
export async function startDemoSession(sessionId: string, joinKey: string): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId, '/start'), { method: 'POST', body: { joinKey } })).data
}

/** Ends the demo for everyone and closes the LiveKit room. Safe to repeat. */
export async function endDemoSession(sessionId: string, joinKey: string): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId, '/end'), { method: 'POST', body: { joinKey }, timeoutMs: 30_000 })).data
}
