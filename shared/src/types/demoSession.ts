import type { SessionStatus } from '../constants/sessionStatuses.js';

/** INSTANT = start the demo now; SCHEDULED = booked for later (calendar flow). */
export const DEMO_SESSION_TYPES = ['INSTANT', 'SCHEDULED'] as const;
export type DemoSessionType = (typeof DEMO_SESSION_TYPES)[number];

/**
 * Public demo session model.
 * Browser connection URLs and other privileged data stay backend-only.
 */
export interface DemoSession {
  id: string;
  productId: string;
  prospectId: string;
  type: DemoSessionType;
  roomName: string;
  status: SessionStatus;
  assignedTeamMemberId: string | null;
  /** ISO-8601 timestamps */
  scheduledFor: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
