import type {
  AvailabilityStatus,
  CreateTeamMemberRequest,
  ExpertInvitationLink,
  TeamMember,
} from '@metamate/shared'
import { apiRequest } from './apiClient'

/**
 * Team members API (operator only; backend: routes/teamMemberRoutes.ts).
 * When the server sets OPERATOR_API_KEY, every call needs it as a Bearer token. The key is kept for
 * this tab only (sessionStorage) and is never logged.
 */

const OPERATOR_KEY_STORAGE = 'metamate:operatorKey'

export function loadOperatorKey(): string | null {
  try {
    return sessionStorage.getItem(OPERATOR_KEY_STORAGE)
  } catch {
    return null
  }
}

export function saveOperatorKey(key: string | null): void {
  try {
    if (key) sessionStorage.setItem(OPERATOR_KEY_STORAGE, key)
    else sessionStorage.removeItem(OPERATOR_KEY_STORAGE)
  } catch {
    // storage disabled: the key lives for this page view only
  }
}

function headers(): Record<string, string> | undefined {
  const key = loadOperatorKey()
  return key ? { Authorization: `Bearer ${key}` } : undefined
}

export async function listTeamMembers(signal?: AbortSignal): Promise<TeamMember[]> {
  return (await apiRequest<TeamMember[]>('/team-members', { headers: headers(), signal })).data
}

export async function createTeamMember(request: CreateTeamMemberRequest): Promise<TeamMember> {
  return (await apiRequest<TeamMember>('/team-members', { method: 'POST', body: request, headers: headers() })).data
}

export async function updateTeamMemberAvailability(id: string, availabilityStatus: AvailabilityStatus): Promise<TeamMember> {
  return (
    await apiRequest<TeamMember>(`/team-members/${encodeURIComponent(id)}/availability`, {
      method: 'PATCH',
      body: { availabilityStatus },
      headers: headers(),
    })
  ).data
}

/** Live hand-off invitation links (contain join keys: show to operators only). */
export async function listExpertInvitations(signal?: AbortSignal): Promise<ExpertInvitationLink[]> {
  return (await apiRequest<ExpertInvitationLink[]>('/team-members/invitations', { headers: headers(), signal })).data
}
