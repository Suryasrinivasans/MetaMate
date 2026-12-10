export const TEAM_MEMBER_ROLES = [
  'SALES',
  'BUSINESS_ANALYST',
  'ACCOUNT_MANAGER',
  'PRODUCT_SPECIALIST',
  'OPERATIONS',
] as const;
export type TeamMemberRole = (typeof TEAM_MEMBER_ROLES)[number];

export const AVAILABILITY_STATUSES = ['AVAILABLE', 'BUSY', 'OFFLINE'] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamMemberRole;
  availabilityStatus: AvailabilityStatus;
  /** ISO-8601 timestamp */
  createdAt: string;
}
