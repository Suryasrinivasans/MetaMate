import type { AnalyticsOverview, CallReport, DemoAnalytics } from '@metamate/shared'
import { apiRequest } from './apiClient'

/** Staff analytics (Admin overview; call reports for Admin or the Support who took part). */
export async function getOverview(signal?: AbortSignal): Promise<AnalyticsOverview> {
  return (await apiRequest<AnalyticsOverview>('/analytics/overview', { signal })).data
}

export async function getCallReport(sessionId: string, signal?: AbortSignal): Promise<CallReport> {
  return (await apiRequest<CallReport>(`/demo-sessions/${encodeURIComponent(sessionId)}/report`, { signal })).data
}

/** Admin: (re)build the AI summary for an ended demo. Uses the AI provider once. */
export async function generateReport(sessionId: string): Promise<DemoAnalytics> {
  return (await apiRequest<DemoAnalytics>(`/demo-sessions/${encodeURIComponent(sessionId)}/analytics/generate`, { method: 'POST', timeoutMs: 60_000 })).data
}
