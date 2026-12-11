import type {
  BookFollowUpResponse,
  FollowUpOptions,
  ConversationMessage,
  CreateDemoSessionRequest,
  CreateDemoSessionResponse,
  DemoLobby,
  DemoSession,
  Escalation,
  SessionEscalation,
  HandoffBundle,
  IssuedJoinKey,
  JoinDemoSessionResponse,
  ProspectFeedbackRequest,
  ScheduleDemoRequest,
  ScheduleDemoResponse,
} from '@metamate/shared'
import { apiRequest } from './apiClient'

/**
 * Demo session API (backend: /api/demo-sessions).
 * Join keys travel only in JSON bodies or the Authorization header; never in URLs or logs.
 * Link-holder calls use `auth: { joinKey }` explicitly so a staff sign-in in the same browser never
 * changes what a prospect or invited teammate can do.
 */

const path = (sessionId: string, action = '') => `/demo-sessions/${encodeURIComponent(sessionId)}${action}`

// ---------- Admin ----------

/** Admin: instant demo / test call. */
export async function createDemoSession(request: CreateDemoSessionRequest): Promise<CreateDemoSessionResponse> {
  return (await apiRequest<CreateDemoSessionResponse>('/demo-sessions', { method: 'POST', body: request, timeoutMs: 30_000 })).data
}

/** Admin: book a demo for later. */
export async function scheduleDemo(request: ScheduleDemoRequest): Promise<ScheduleDemoResponse> {
  return (await apiRequest<ScheduleDemoResponse>('/demo-sessions/schedule', { method: 'POST', body: request, timeoutMs: 30_000 })).data
}

// ---------- Link holders (prospect / invited teammate) ----------

export async function getDemoSession(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId), { signal, auth: { joinKey } })).data
}

export async function getLobby(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<DemoLobby> {
  return (await apiRequest<DemoLobby>(path(sessionId, '/lobby'), { method: 'POST', body: { joinKey }, signal, auth: 'none' })).data
}

/** Returns a short-lived LiveKit token for the participant named in the join key. Never store it. */
export async function joinDemoSession(sessionId: string, joinKey: string): Promise<JoinDemoSessionResponse> {
  return (await apiRequest<JoinDemoSessionResponse>(path(sessionId, '/join'), { method: 'POST', body: { joinKey }, timeoutMs: 30_000, auth: 'none' })).data
}

/** READY -> IN_PROGRESS. Idempotent once the demo is in progress. */
export async function startDemoSession(sessionId: string, joinKey: string): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId, '/start'), { method: 'POST', body: { joinKey }, auth: 'none' })).data
}

/** Ends the demo for everyone and closes the LiveKit room. Prospect only. Safe to repeat. */
export async function endDemoSession(sessionId: string, joinKey: string): Promise<DemoSession> {
  return (await apiRequest<DemoSession>(path(sessionId, '/end'), { method: 'POST', body: { joinKey }, timeoutMs: 30_000, auth: 'none' })).data
}

export async function getTranscript(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<ConversationMessage[]> {
  return (await apiRequest<ConversationMessage[]>(path(sessionId, '/transcript'), { method: 'POST', body: { joinKey }, signal, auth: 'none' })).data
}

/** Newest first, each with the assignee's public summary (no email). */
export async function listEscalations(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<SessionEscalation[]> {
  return (await apiRequest<SessionEscalation[]>(path(sessionId, '/escalations'), { signal, auth: { joinKey } })).data
}

/** Prospect's typed question. The reply also arrives as a conversation event. */
export async function askQuestion(sessionId: string, joinKey: string, text: string): Promise<{ reply: string; intent: string }> {
  return (
    await apiRequest<{ reply: string; intent: string }>(path(sessionId, '/runtime/message'), {
      method: 'POST',
      body: { text, joinKey },
      timeoutMs: 45_000,
      auth: 'none',
    })
  ).data
}

/** Prospect's "Talk to a human". */
export async function requestHuman(sessionId: string, joinKey: string, question: string): Promise<Escalation> {
  return (await apiRequest<SessionEscalation>(path(sessionId, '/escalate'), { method: 'POST', body: { question, joinKey }, timeoutMs: 30_000, auth: 'none' })).data.escalation
}

export async function saveFeedback(sessionId: string, joinKey: string, feedback: ProspectFeedbackRequest): Promise<void> {
  await apiRequest(path(sessionId, '/feedback'), { method: 'POST', body: { joinKey, ...feedback }, auth: 'none' })
}

// ---------- Invited teammate ----------

export async function getHandoff(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<HandoffBundle> {
  return (await apiRequest<HandoffBundle>(path(sessionId, '/handoff'), { method: 'POST', body: { joinKey }, signal, timeoutMs: 30_000, auth: 'none' })).data
}

/** Teammate line typed in the call; "MetaMate, continue" hands back. Team member comes from the key. */
export async function sendTeammateMessage(sessionId: string, joinKey: string, text: string): Promise<{ resumed: boolean }> {
  return (await apiRequest<{ resumed: boolean }>(path(sessionId, '/runtime/human-message'), { method: 'POST', body: { text, joinKey }, auth: 'none' })).data
}

/** Hand back to MetaMate (assigned teammate). Idempotent. */
export async function resolveEscalation(escalationId: string, joinKey: string): Promise<Escalation> {
  return (await apiRequest<SessionEscalation>(`/escalations/${encodeURIComponent(escalationId)}/resolve`, { method: 'POST', body: { joinKey }, timeoutMs: 30_000, auth: 'none' })).data.escalation
}

/** Signed-in Support: their personal join key for a handoff assigned to them. */
export async function issueHandoffJoinKey(escalationId: string): Promise<IssuedJoinKey> {
  return (await apiRequest<IssuedJoinKey>(`/escalations/${encodeURIComponent(escalationId)}/join-key`, { method: 'POST' })).data
}

/** Follow-up times (PROSPECT). `available` is false when no calendar is configured on the server. */
export async function getFollowUpOptions(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<FollowUpOptions> {
  return (await apiRequest<FollowUpOptions>(path(sessionId, '/follow-up'), { signal, auth: { joinKey } })).data
}

/** Books one of the offered times as a real calendar event (409 if the slot was taken meanwhile). */
export async function bookFollowUp(sessionId: string, joinKey: string, start: string): Promise<BookFollowUpResponse> {
  return (await apiRequest<BookFollowUpResponse>(path(sessionId, '/follow-up'), { method: 'POST', body: { start, joinKey }, timeoutMs: 30_000, auth: 'none' })).data
}
