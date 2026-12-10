import type { TeamMemberRole } from './teamMember.js';

/** Why the AI handed off (spec FR-08). */
export const ESCALATION_CATEGORIES = [
  'PRICING',
  'DISCOUNT',
  'CONTRACT',
  'LEGAL_COMPLIANCE',
  'CUSTOM_INTEGRATION',
  'UNSUPPORTED_FEATURE',
  'BUSINESS_JUDGEMENT',
  'UNKNOWN_ANSWER',
  'HUMAN_REQUESTED',
] as const;
export type EscalationCategory = (typeof ESCALATION_CATEGORIES)[number];

export const ESCALATION_STATUSES = ['REQUESTED', 'ASSIGNED', 'ACCEPTED', 'RESOLVED', 'UNAVAILABLE'] as const;
export type EscalationStatus = (typeof ESCALATION_STATUSES)[number];

export interface Escalation {
  id: string;
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
  requiredRole: TeamMemberRole;
  assignedTeamMemberId: string | null;
  status: EscalationStatus;
  /** ISO-8601 timestamps */
  createdAt: string;
  acceptedAt: string | null;
  resolvedAt: string | null;
}
