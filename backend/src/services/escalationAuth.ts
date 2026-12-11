import type { ParticipantRole } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { assertJoinKeysAvailable, verifyJoinGrant, type JoinGrant } from '../utils/sessionJoinToken.js';

export interface JoinKeyExpectation {
  sessionId: string;
  roles: readonly ParticipantRole[];
  /** When set, a PROSPECT key must belong to this prospect. */
  prospectId?: string;
  /**
   * For HUMAN keys: the team member the escalation is assigned to. A HUMAN key is accepted only when
   * this is set and matches, so a teammate can't act on someone else's escalation.
   */
  assignedTeamMemberId?: string | null;
}

/**
 * Authorises an escalation action with the caller's existing join key (the same signed key Dev A issues
 * for joining the room). Never says why a key failed; never logs the key.
 */
export function authorizeJoinKey(joinKey: string, expected: JoinKeyExpectation): JoinGrant {
  assertJoinKeysAvailable();
  const grant = verifyJoinGrant(joinKey);
  if (!grant || grant.sessionId !== expected.sessionId) {
    throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  }
  if (!expected.roles.includes(grant.role)) {
    throw new AppError(403, 'FORBIDDEN', 'This join link does not allow that action.');
  }
  if (grant.role === 'PROSPECT' && expected.prospectId !== undefined && grant.subject !== expected.prospectId) {
    throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  }
  if (grant.role === 'HUMAN' && (!expected.assignedTeamMemberId || grant.subject !== expected.assignedTeamMemberId)) {
    throw new AppError(403, 'FORBIDDEN', 'This join link does not allow that action.');
  }
  return grant;
}
