import type {
  AvailabilityStatus,
  ClientSummary,
  CreateProspectRequest,
  CreateTeamMemberRequest,
  DemoListItem,
  MeResponse,
  PendingHandoff,
  Prospect,
  TeamMember,
  UpdateTeamMemberRequest,
} from '@metamate/shared'
import { apiRequest } from './apiClient'

/** Staff directory API (team, me, clients, demo lists). Uses the signed-in staff token. */

export async function listTeam(signal?: AbortSignal): Promise<TeamMember[]> {
  return (await apiRequest<TeamMember[]>('/team-members', { signal })).data
}
export async function createTeamMember(request: CreateTeamMemberRequest): Promise<TeamMember> {
  return (await apiRequest<TeamMember>('/team-members', { method: 'POST', body: request })).data
}
export async function updateTeamMember(id: string, patch: UpdateTeamMemberRequest): Promise<TeamMember> {
  return (await apiRequest<TeamMember>(`/team-members/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch })).data
}
export async function deleteTeamMember(id: string): Promise<void> {
  await apiRequest(`/team-members/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function getMe(signal?: AbortSignal): Promise<MeResponse> {
  return (await apiRequest<MeResponse>('/me', { signal })).data
}
export async function setMyAvailability(availabilityStatus: AvailabilityStatus): Promise<TeamMember> {
  return (await apiRequest<TeamMember>('/me/availability', { method: 'PATCH', body: { availabilityStatus } })).data
}
export async function listMyHandoffs(signal?: AbortSignal): Promise<PendingHandoff[]> {
  return (await apiRequest<PendingHandoff[]>('/me/handoffs', { signal })).data
}

export async function listDemos(signal?: AbortSignal): Promise<DemoListItem[]> {
  return (await apiRequest<DemoListItem[]>('/demo-sessions', { signal })).data
}

export async function listClients(signal?: AbortSignal): Promise<ClientSummary[]> {
  return (await apiRequest<ClientSummary[]>('/clients', { signal })).data
}
export async function createClient(request: CreateProspectRequest): Promise<Prospect> {
  return (await apiRequest<Prospect>('/clients', { method: 'POST', body: request })).data
}
