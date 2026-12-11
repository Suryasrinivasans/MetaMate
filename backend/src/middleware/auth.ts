import type { Request, RequestHandler, Response } from 'express';
import type { ParticipantRole, StaffRole } from '@metamate/shared';
import { AppError } from './errorHandler.js';
import { authorizeJoinKey } from '../services/escalationAuth.js';
import { findSessionById, isSessionParticipant } from '../storage/sessionStore.js';
import type { DemoSessionRow } from '../storage/schema.js';
import { isStaffTokenShaped, verifyStaffToken, type StaffClaims } from '../utils/staffToken.js';
import { verifyJoinGrant, type JoinGrant } from '../utils/sessionJoinToken.js';

/**
 * Server-side authorization. Two kinds of credential:
 *  - staff token (mms1.*) in `Authorization: Bearer`: Admin or Support, from POST /api/auth/login;
 *  - join key (mmj1.*), sent as `joinKey` in the JSON body (existing endpoints) or as the bearer token
 *    (GET endpoints): scoped to one session and one participant.
 * The frontend hiding a button is never the check; these are.
 */

const AUTH_REQUIRED = () => new AppError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
const FORBIDDEN = () => new AppError(403, 'FORBIDDEN', 'You do not have access to this.');

export function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

/** Staff claims from the bearer token; null when there is no staff token. Throws 401 for a bad one. */
export function staffFromRequest(req: Request): StaffClaims | null {
  const token = bearerToken(req);
  if (!token || !isStaffTokenShaped(token)) return null;
  const claims = verifyStaffToken(token);
  if (!claims) throw new AppError(401, 'SESSION_EXPIRED', 'Your sign-in has expired. Please sign in again.');
  return claims;
}

/** Route guard: a valid staff token with one of the roles. Puts the claims in res.locals.staff. */
export function requireStaff(...roles: StaffRole[]): RequestHandler {
  return (req, res, next) => {
    const staff = staffFromRequest(req);
    if (!staff) throw AUTH_REQUIRED();
    if (!roles.includes(staff.role)) throw FORBIDDEN();
    res.locals['staff'] = staff;
    next();
  };
}

export function currentStaff(res: Response): StaffClaims {
  const staff = res.locals['staff'] as StaffClaims | undefined;
  if (!staff) throw AUTH_REQUIRED();
  return staff;
}

export type SessionAccess =
  | { kind: 'staff'; staff: StaffClaims; session: DemoSessionRow }
  | { kind: 'join'; grant: JoinGrant; session: DemoSessionRow };

export interface SessionAccessRules {
  /** Join-key roles allowed (PROSPECT must be this session's prospect; HUMAN must be a participant). */
  join?: readonly ParticipantRole[];
  /** Staff roles allowed. SUPPORT is only allowed for sessions they took part in. */
  staff?: readonly StaffRole[];
}

export function joinKeyFrom(req: Request): string | null {
  const body = req.body as unknown;
  if (body && typeof body === 'object' && 'joinKey' in body) {
    const key = (body as { joinKey: unknown }).joinKey;
    if (typeof key === 'string' && key.length > 0 && key.length <= 2048) return key;
  }
  const token = bearerToken(req);
  return token && !isStaffTokenShaped(token) ? token : null;
}

/**
 * Checks the caller may act on this session. Never reveals whether a session exists to callers
 * without a credential (401 first), and never says why a key failed.
 */
export async function authorizeSessionAccess(req: Request, sessionId: string, rules: SessionAccessRules): Promise<SessionAccess> {
  const staff = staffFromRequest(req);
  if (staff) {
    if (!rules.staff?.includes(staff.role)) throw FORBIDDEN();
    const session = await findSessionById(sessionId);
    if (!session) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
    if (staff.role === 'SUPPORT' && !(staff.teamMemberId && (await isSessionParticipant(sessionId, staff.teamMemberId)))) {
      throw FORBIDDEN();
    }
    return { kind: 'staff', staff, session };
  }

  const joinKey = joinKeyFrom(req);
  if (!joinKey || !rules.join?.length) throw AUTH_REQUIRED();
  const session = await findSessionById(sessionId);
  if (!session) throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  const grant = authorizeJoinKey(joinKey, {
    sessionId,
    roles: rules.join,
    prospectId: session.prospectId,
    // HUMAN keys are issued per escalation; for session-level access the holder must be a participant.
    assignedTeamMemberId: rules.join.includes('HUMAN') ? (await humanParticipant(joinKey, sessionId)) : null,
  });
  return { kind: 'join', grant, session };
}

/** The HUMAN key's subject when that team member is a participant of the session; otherwise null. */
async function humanParticipant(joinKey: string, sessionId: string): Promise<string | null> {
  const grant = verifyJoinGrant(joinKey);
  if (!grant || grant.role !== 'HUMAN' || grant.sessionId !== sessionId) return null;
  return (await isSessionParticipant(sessionId, grant.subject)) ? grant.subject : null;
}
