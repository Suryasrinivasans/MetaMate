import type {
  AcceptEscalationResponse,
  BookFollowUpResponse,
  ExpertInvitation,
  FollowUpOptions,
  HandoffContext,
  SessionEscalation,
} from '@metamate/shared'
import { apiRequest } from './apiClient'

/**
 * Escalation API (backend: routes/escalationRoutes.ts). Every call is authorised with the caller's
 * join key as a Bearer token: the prospect's key, or the expert's invitation key. Never log it.
 */

const auth = (joinKey: string) => ({ Authorization: `Bearer ${joinKey}` })
const session = (sessionId: string, action: string) => `/demo-sessions/${encodeURIComponent(sessionId)}${action}`
const escalation = (escalationId: string, action: string) => `/escalations/${encodeURIComponent(escalationId)}${action}`

/** Hand-offs of this session, newest first. */
export async function listSessionEscalations(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<SessionEscalation[]> {
  return (await apiRequest<SessionEscalation[]>(session(sessionId, '/escalations'), { headers: auth(joinKey), signal })).data
}

/** "Talk to a human" (prospect). 409 ESCALATION_ACTIVE if one is already in progress. */
export async function requestEscalation(sessionId: string, joinKey: string, question: string): Promise<SessionEscalation> {
  return (
    await apiRequest<SessionEscalation>(session(sessionId, '/escalate'), {
      method: 'POST',
      headers: auth(joinKey),
      body: { question },
      timeoutMs: 30_000,
    })
  ).data
}

/** Invitation preview for the expert (HUMAN key). */
export async function getExpertInvitation(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<ExpertInvitation> {
  return (await apiRequest<ExpertInvitation>(session(sessionId, '/invitation'), { headers: auth(joinKey), signal })).data
}

/** The assigned expert accepts. Joining the call is a separate step (POST /demo-sessions/:id/join). */
export async function acceptEscalation(escalationId: string, joinKey: string): Promise<AcceptEscalationResponse> {
  return (await apiRequest<AcceptEscalationResponse>(escalation(escalationId, '/accept'), { method: 'POST', headers: auth(joinKey) })).data
}

/** Expert: "Return to MetaMate". Prospect: cancel while waiting. Idempotent once resolved. */
export async function resolveEscalation(escalationId: string, joinKey: string): Promise<SessionEscalation> {
  return (await apiRequest<SessionEscalation>(escalation(escalationId, '/resolve'), { method: 'POST', headers: auth(joinKey) })).data
}

/** Briefing for the assigned expert (may take a few seconds: it is summarised by the AI). */
export async function getHandoffContext(escalationId: string, joinKey: string, signal?: AbortSignal): Promise<HandoffContext> {
  return (await apiRequest<HandoffContext>(escalation(escalationId, '/handoff-context'), { headers: auth(joinKey), signal, timeoutMs: 30_000 })).data
}

export async function getFollowUpOptions(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<FollowUpOptions> {
  return (await apiRequest<FollowUpOptions>(session(sessionId, '/follow-up'), { headers: auth(joinKey), signal, timeoutMs: 30_000 })).data
}

export async function bookFollowUp(sessionId: string, joinKey: string, start: string): Promise<BookFollowUpResponse> {
  return (
    await apiRequest<BookFollowUpResponse>(session(sessionId, '/follow-up'), {
      method: 'POST',
      headers: auth(joinKey),
      body: { start },
      timeoutMs: 30_000,
    })
  ).data
}
