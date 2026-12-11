import type { ParticipantRole } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { assertJoinKeysAvailable, verifyJoinGrant, type JoinGrant } from '../utils/sessionJoinToken.js';

/**
 * Authorisation for the AI runtime routes (`/api/demo-sessions/:id/runtime/*`). Identity always comes
 * from verified credentials (the signed join key or the operator key), never from the request body.
 *
 * | action        | operator | join key                                   |
 * |---------------|----------|--------------------------------------------|
 * | start         | yes      | this session's prospect                    |
 * | message       | yes      | this session's prospect                    |
 * | human-message | no       | an invited teammate of this session (HUMAN) |
 * | transcribe    | yes      | this session's prospect or teammate        |
 * | view          | yes      | none: the live-view URL controls the browser |
 * | end           | yes      | this session's prospect                    |
 *
 * "Operator" follows `isOperatorRequest`: the configured OPERATOR_API_KEY, or (only while that key is
 * unset in local development) a request with no credentials, so the documented dev curl commands work.
 */
export type RuntimeAction = 'start' | 'message' | 'human-message' | 'transcribe' | 'view' | 'end';

interface Policy {
  operator: boolean;
  roles: readonly ParticipantRole[];
}

export const RUNTIME_POLICY: Readonly<Record<RuntimeAction, Policy>> = {
  start: { operator: true, roles: ['PROSPECT'] },
  message: { operator: true, roles: ['PROSPECT'] },
  'human-message': { operator: false, roles: ['HUMAN'] },
  transcribe: { operator: true, roles: ['PROSPECT', 'HUMAN'] },
  view: { operator: true, roles: [] },
  end: { operator: true, roles: ['PROSPECT'] },
};

export type RuntimeCaller =
  | { kind: 'OPERATOR' }
  | { kind: 'PROSPECT'; grant: JoinGrant }
  | { kind: 'HUMAN'; grant: JoinGrant; teamMemberId: string; name: string };

export interface RuntimeAuthDeps {
  /** True for an operator request (see module comment). */
  isOperator(): boolean;
  /** The session's prospect id, or null when the session does not exist. */
  findSessionProspectId(sessionId: string): Promise<string | null>;
  /** The team member's display name, or null when the member does not exist. */
  findTeamMemberName(teamMemberId: string): Promise<string | null>;
}

const invalidKey = (): AppError => new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
const forbidden = (): AppError => new AppError(403, 'FORBIDDEN', 'This join link does not allow that action.');

/** Throws 401/403 AppErrors that never say why a key failed. Never logs the key. */
export async function authorizeRuntime(
  sessionId: string,
  joinKey: string | null,
  action: RuntimeAction,
  deps: RuntimeAuthDeps,
): Promise<RuntimeCaller> {
  const policy = RUNTIME_POLICY[action];
  if (policy.operator && deps.isOperator()) return { kind: 'OPERATOR' };
  if (policy.roles.length === 0) {
    throw new AppError(401, 'OPERATOR_AUTH_REQUIRED', 'An operator key is required for this action.');
  }
  if (!joinKey) throw invalidKey();
  assertJoinKeysAvailable();
  const grant = verifyJoinGrant(joinKey);
  if (!grant || grant.sessionId !== sessionId) throw invalidKey();
  if (!policy.roles.includes(grant.role)) throw forbidden();

  if (grant.role === 'PROSPECT') {
    const prospectId = await deps.findSessionProspectId(sessionId);
    if (!prospectId || prospectId !== grant.subject) throw invalidKey();
    return { kind: 'PROSPECT', grant };
  }
  if (grant.role === 'HUMAN') {
    const name = await deps.findTeamMemberName(grant.subject);
    if (name === null) throw invalidKey();
    return { kind: 'HUMAN', grant, teamMemberId: grant.subject, name };
  }
  throw forbidden(); // AGENT keys are never accepted over HTTP
}

/**
 * A teammate line may name a team member in the body (legacy field); it must be the caller's own
 * identity from the join key, so nobody can speak as another teammate.
 */
export function assertSameTeamMember(caller: RuntimeCaller, claimedTeamMemberId: string | undefined): void {
  if (caller.kind !== 'HUMAN') throw forbidden();
  if (claimedTeamMemberId !== undefined && claimedTeamMemberId !== caller.teamMemberId) throw forbidden();
}
