import type {
  AvailabilityStatus,
  ConversationMessage,
  EscalationCategory,
  SessionStatus,
  TeamMemberRole,
} from '@metamate/shared'
import type { Availability, DemoStatus, ExpertCategory, Tone, TranscriptLine } from '@/common/lib/types'

/**
 * Typed mappings from the backend contracts (@metamate/shared) to the delivered UI's prop types.
 * Containers in routes/ use these; the delivered presentational components stay unchanged.
 */

export const ROLE_LABELS: Record<TeamMemberRole, string> = {
  SALES: 'Sales',
  BUSINESS_ANALYST: 'Business analyst',
  ACCOUNT_MANAGER: 'Account manager',
  PRODUCT_SPECIALIST: 'Product specialist',
  OPERATIONS: 'Operations',
}

export const roleLabel = (role: string): string =>
  ROLE_LABELS[role as TeamMemberRole] ?? role.charAt(0) + role.slice(1).toLowerCase().replace(/_/g, ' ')

const ROLE_CATEGORY: Record<TeamMemberRole, ExpertCategory> = {
  SALES: 'sales',
  BUSINESS_ANALYST: 'pricing',
  ACCOUNT_MANAGER: 'sales',
  PRODUCT_SPECIALIST: 'product',
  OPERATIONS: 'ops',
}
export const roleCategory = (role: TeamMemberRole): ExpertCategory => ROLE_CATEGORY[role] ?? 'product'

/** What each role answers (from the escalation routing rules in the backend). */
const ROLE_TOPICS: Record<TeamMemberRole, string> = {
  SALES: 'Pricing, discounts, contracts',
  BUSINESS_ANALYST: 'Business questions, pricing detail',
  ACCOUNT_MANAGER: 'Accounts, renewals, legal',
  PRODUCT_SPECIALIST: 'Features, integrations, how-to',
  OPERATIONS: 'Setup, operations, support',
}
export const roleTopics = (role: TeamMemberRole): string => ROLE_TOPICS[role] ?? ''

export const toAvailability = (status: AvailabilityStatus): Availability =>
  status === 'AVAILABLE' ? 'available' : status === 'BUSY' ? 'busy' : 'offline'

export const fromAvailability = (status: Availability): AvailabilityStatus =>
  status === 'available' ? 'AVAILABLE' : status === 'busy' ? 'BUSY' : 'OFFLINE'

export function toDemoStatus(status: SessionStatus, scheduledFor: string | null): DemoStatus {
  if (status === 'IN_PROGRESS' || status === 'ESCALATING') return 'live'
  if (status === 'COMPLETED') return 'done'
  if (status === 'FAILED') return 'cancelled'
  // CREATED / INITIALIZING / READY: not started yet. A scheduled time well in the past = nobody came.
  if (scheduledFor && Date.parse(scheduledFor) < Date.now() - 60 * 60 * 1000) return 'no-show'
  return 'scheduled'
}

const TONES: Tone[] = ['ink', 'orange', 'bone', 'gray']
/** Stable tone per product (there is no tone column): a hash of the id. */
export function toneFor(id: string): Tone {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return TONES[Math.abs(h) % TONES.length]!
}

export const CATEGORY_LABELS: Record<EscalationCategory, string> = {
  PRICING: 'Pricing',
  DISCOUNT: 'Discounts',
  CONTRACT: 'Contracts',
  LEGAL_COMPLIANCE: 'Legal & compliance',
  CUSTOM_INTEGRATION: 'Integrations',
  UNSUPPORTED_FEATURE: 'Unsupported features',
  BUSINESS_JUDGEMENT: 'Business questions',
  UNKNOWN_ANSWER: 'Open questions',
  HUMAN_REQUESTED: 'Talking to a person',
}
export const categoryLabel = (c: EscalationCategory): string => CATEGORY_LABELS[c] ?? c
/** Lower-case form for use inside a sentence ("asked about pricing"), as the delivered copy does. */
export const categoryPhrase = (c: EscalationCategory): string => categoryLabel(c).toLowerCase()

export function toTranscriptLine(m: ConversationMessage): TranscriptLine {
  const speaker: TranscriptLine['speaker'] = m.speaker === 'AGENT' ? 'ai' : m.speaker === 'HUMAN' ? 'teammate' : 'client'
  const name = m.speaker === 'AGENT' ? 'MetaMate' : (m.speakerName ?? (m.speaker === 'HUMAN' ? 'Support' : 'Guest'))
  return { id: m.id, speaker, name, text: m.text, at: m.timestamp }
}

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name

export const errorText = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback)
