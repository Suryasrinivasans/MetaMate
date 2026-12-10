export const TEAM_MEMBER_ROLES = [
  'SALES',
  'BUSINESS_ANALYST',
  'ACCOUNT_MANAGER',
  'PRODUCT_SPECIALIST',
  'OPERATIONS',
] as const;
export type TeamMemberRole = (typeof TEAM_MEMBER_ROLES)[number];

/**
 * Application availability, set manually in MetaMate. This is NOT verified
 * calendar availability (that comes from the calendar integration, if built).
 */
export const AVAILABILITY_STATUSES = ['AVAILABLE', 'BUSY', 'OFFLINE'] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

/** Full team member, for the admin Team Members page. */
export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamMemberRole;
  availabilityStatus: AvailabilityStatus;
  /** ISO-8601 timestamps */
  createdAt: string;
  updatedAt: string;
}

/** What a prospect may see about a team member (no email). Used in escalation events. */
export interface TeamMemberSummary {
  id: string;
  name: string;
  role: TeamMemberRole;
}

/** POST /api/team-members */
export interface CreateTeamMemberRequest {
  name: string;
  email: string;
  role: TeamMemberRole;
  availabilityStatus?: AvailabilityStatus;
}

/** PATCH /api/team-members/:id/availability */
export interface UpdateTeamMemberAvailabilityRequest {
  availabilityStatus: AvailabilityStatus;
}
