import type { Participant } from 'livekit-client'
import type { ParticipantRole } from '@metamate/shared'

/**
 * Role of a LiveKit participant. The backend sets the `role` attribute in every token
 * (identities are prospect-<id>, human-<id>, agent-<sessionId>; see docs/API_CONTRACTS.md).
 */
export function participantRole(participant: Participant): ParticipantRole | null {
  const role = participant.attributes?.role
  if (role === 'PROSPECT' || role === 'HUMAN' || role === 'AGENT') return role
  if (participant.identity.startsWith('agent-')) return 'AGENT'
  if (participant.identity.startsWith('human-')) return 'HUMAN'
  if (participant.identity.startsWith('prospect-')) return 'PROSPECT'
  return null
}

export const isAgentParticipant = (participant: Participant) => participantRole(participant) === 'AGENT'

export const ROLE_LABELS: Record<ParticipantRole, string> = {
  PROSPECT: 'Guest',
  HUMAN: 'MetaMate team',
  AGENT: 'AI agent',
}
