import type { AnalyticsOverview, ConversationMessage, DemoAnalytics, DemoSession } from '@metamate/shared'
import { apiRequest } from './apiClient'
import { loadOperatorKey } from './teamMemberApi'

/**
 * Analytics and session history (backend: routes/analyticsRoutes.ts, routes/demoSessionRoutes.ts).
 * Operator calls send the operator key kept in this tab (entered on /team); a participant sends their
 * own join key. Neither is ever put in a URL.
 */

function bearer(key: string | null): Record<string, string> | undefined {
  return key ? { Authorization: `Bearer ${key}` } : undefined
}

/** Operator: newest sessions first. */
export async function listDemoSessions(limit = 50, signal?: AbortSignal): Promise<DemoSession[]> {
  return (await apiRequest<DemoSession[]>(`/demo-sessions?limit=${limit}`, { headers: bearer(loadOperatorKey()), signal })).data
}

/** Operator: recorded facts across demos. */
export async function getAnalyticsOverview(signal?: AbortSignal): Promise<AnalyticsOverview> {
  return (await apiRequest<AnalyticsOverview>('/analytics/overview', { headers: bearer(loadOperatorKey()), signal })).data
}

/**
 * One session's report. 404 ANALYTICS_NOT_READY while it is being generated (the first GET after the
 * demo ended starts generation), 404 SESSION_NOT_FOUND for an unknown session.
 */
export async function getSessionAnalytics(sessionId: string, joinKey: string | null, signal?: AbortSignal): Promise<DemoAnalytics> {
  const path = `/demo-sessions/${encodeURIComponent(sessionId)}/analytics`
  return (await apiRequest<DemoAnalytics>(path, { headers: bearer(joinKey ?? loadOperatorKey()), signal })).data
}

/** Transcript so far, for a participant of the session. */
export async function listSessionMessages(sessionId: string, joinKey: string, signal?: AbortSignal): Promise<ConversationMessage[]> {
  const path = `/demo-sessions/${encodeURIComponent(sessionId)}/messages`
  return (await apiRequest<ConversationMessage[]>(path, { headers: bearer(joinKey), signal })).data
}
