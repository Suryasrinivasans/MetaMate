import type { TeamMemberRole } from '@metamate/shared'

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
