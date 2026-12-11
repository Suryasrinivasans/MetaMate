import type { SessionStatus } from '../constants/sessionStatuses.js';
import type { CreateProspectRequest, Prospect } from './prospect.js';

/** INSTANT = start the demo now; SCHEDULED = booked for later (calendar flow). */
export const DEMO_SESSION_TYPES = ['INSTANT', 'SCHEDULED'] as const;
export type DemoSessionType = (typeof DEMO_SESSION_TYPES)[number];

/** Who a LiveKit participant is. Encoded in the participant's token by the backend. */
export const PARTICIPANT_ROLES = ['PROSPECT', 'HUMAN', 'AGENT'] as const;
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];

/**
 * Public demo session model.
 * Never contains LiveKit API credentials, participant tokens, join keys or browser URLs.
 * Backend-only DB fields: calendar_event_id.
 */
export interface DemoSession {
  id: string;
  productId: string;
  prospectId: string;
  type: DemoSessionType;
  roomName: string;
  status: SessionStatus;
  assignedTeamMemberId: string | null;
  /** Standby Support person booked for this demo (scheduled demos). */
  supportTeamMemberId: string | null;
  /** Short, user-safe reason when status = FAILED; otherwise null. */
  failureReason: string | null;
  /** ISO-8601 timestamps */
  scheduledFor: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** POST /api/demo-sessions. Creates the prospect and an INSTANT session. */
export interface CreateDemoSessionRequest {
  productId: string;
  prospect: CreateProspectRequest;
}

/**
 * Returned once, to the creator only. `joinKey` is the secret that authorises joining
 * this session as the prospect (keep it client-side; never log it).
 */
export interface CreateDemoSessionResponse {
  session: DemoSession;
  prospect: Prospect;
  joinKey: string;
  /** The prospect's personal link (/join/:id#invite=<joinKey>). Same secret as joinKey. */
  prospectJoinUrl: string;
}

/** POST /api/demo-sessions/:id/join */
export interface JoinDemoSessionRequest {
  joinKey: string;
}

/** Everything a browser needs to connect to the LiveKit room. Short-lived; never stored. */
export interface LiveKitConnection {
  /** Public LiveKit Cloud URL (wss://...). Not a secret. */
  serverUrl: string;
  roomName: string;
  participantIdentity: string;
  /** Short-lived JWT scoped to this room and participant. */
  participantToken: string;
  /** ISO-8601 timestamp when the token expires. */
  expiresAt: string;
}

/** Authorised join result. Only ever returned by the join/accept endpoints. */
export interface JoinDemoSessionResponse {
  session: DemoSession;
  role: ParticipantRole;
  livekit: LiveKitConnection;
}
