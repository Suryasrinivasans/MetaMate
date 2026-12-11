import type { EscalationCategory, SessionStatus, TeamMemberRole } from '@metamate/shared'

/** Formats an ISO timestamp from the API in the viewer's locale. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}


export const TEAM_ROLE_LABELS: Record<TeamMemberRole, string> = {
  SALES: 'Sales',
  BUSINESS_ANALYST: 'Business analyst',
  ACCOUNT_MANAGER: 'Account manager',
  PRODUCT_SPECIALIST: 'Product specialist',
  OPERATIONS: 'Operations',
}

/** Formats a time from the API in the viewer's locale, e.g. "Thu, 12 Dec, 10:00". */
export function formatSlot(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** "45 s", "12 min", "1 h 05 min" */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

export const ESCALATION_CATEGORY_LABELS: Record<EscalationCategory, string> = {
  PRICING: 'Pricing',
  DISCOUNT: 'Discounts',
  CONTRACT: 'Contracts',
  LEGAL_COMPLIANCE: 'Legal & compliance',
  CUSTOM_INTEGRATION: 'Integrations',
  UNSUPPORTED_FEATURE: 'Unsupported features',
  BUSINESS_JUDGEMENT: 'Business questions',
  UNKNOWN_ANSWER: 'Unknown answers',
  HUMAN_REQUESTED: 'Asked for a human',
}

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  CREATED: 'Created',
  INITIALIZING: 'Preparing',
  READY: 'Ready',
  IN_PROGRESS: 'In progress',
  ESCALATING: 'With a teammate',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
}

/** Free-text outcome from the AI report, e.g. NEEDS_FOLLOW_UP -> "Needs follow-up". */
export function formatOutcome(outcome: string): string {
  const text = outcome.replace(/_/g, ' ').toLowerCase().trim()
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/follow up/, 'follow-up')
}

/** "Dec 10 · 4:00 PM" */
export function formatShortDateTime(iso: string): string {
  const date = new Date(iso)
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || '?'
}
