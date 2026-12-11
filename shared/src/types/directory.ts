import type { SessionStatus } from '../constants/sessionStatuses.js';
import type { DemoSession } from './demoSession.js';
import type { Escalation } from './escalation.js';
import type { StaffUser } from './auth.js';
import type { AvailabilityStatus, TeamMember, TeamMemberRole, TeamMemberSummary } from './teamMember.js';

/** GET /api/me: the signed-in staff user, plus their team record when they are Support. */
export interface MeResponse {
  user: StaffUser;
  teamMember: TeamMember | null;
}

/** PATCH /api/me/availability (Support, own record only). */
export interface UpdateMyAvailabilityRequest {
  availabilityStatus: AvailabilityStatus;
}

/** PATCH /api/team-members/:id (Admin). */
export interface UpdateTeamMemberRequest {
  name?: string;
  email?: string;
  role?: TeamMemberRole;
  availabilityStatus?: AvailabilityStatus;
}

/** GET /api/me/handoffs: escalations assigned to the signed-in Support person that still need them. */
export interface PendingHandoff {
  escalation: Escalation;
  sessionId: string;
  sessionStatus: SessionStatus;
  productName: string;
  prospect: { name: string; company: string | null };
}

/** GET /api/demo-sessions: one row of the Admin (all) or Support (own) demo list. */
export interface DemoListItem {
  session: DemoSession;
  productName: string;
  prospect: { id: string; name: string; email: string; company: string | null };
  standby: TeamMemberSummary | null;
  /** Escalations in this session, newest first (assignee resolved for display). */
  escalations: Array<{ id: string; status: Escalation['status']; category: Escalation['category']; assignee: TeamMemberSummary | null; createdAt: string }>;
}

/** GET /api/clients (Admin): prospects grouped by email. */
export interface ClientSummary {
  email: string;
  name: string;
  company: string | null;
  jobTitle: string | null;
  demoCount: number;
  /** ISO-8601; null when they have no demos yet. */
  lastDemoAt: string | null;
  nextDemoAt: string | null;
}
