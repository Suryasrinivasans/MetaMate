import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../../src/middleware/errorHandler.js';
import { assertSameTeamMember, authorizeRuntime, type RuntimeAuthDeps } from '../../src/services/runtimeAuth.js';
import { signJoinGrant } from '../../src/utils/sessionJoinToken.js';

/** Real signed keys (in-process secret), fake lookups: no DB, no network. */
const SESSION = '11111111-1111-4111-8111-111111111111';
const OTHER_SESSION = '22222222-2222-4222-8222-222222222222';
const PROSPECT_ID = 'prospect-1';
const PRIYA = 'member-priya';

const key = (sessionId: string, role: 'PROSPECT' | 'HUMAN' | 'AGENT', subject: string, ttl = 600): string =>
  signJoinGrant({ sessionId, role, subject, name: subject }, ttl);
const prospectKey = key(SESSION, 'PROSPECT', PROSPECT_ID);
const otherProspectKey = key(SESSION, 'PROSPECT', 'prospect-2');
const expertKey = key(SESSION, 'HUMAN', PRIYA);
const unknownMemberKey = key(SESSION, 'HUMAN', 'member-deleted');
const agentKey = key(SESSION, 'AGENT', 'agent');
const otherSessionKey = key(OTHER_SESSION, 'PROSPECT', PROSPECT_ID);
const expiredKey = key(SESSION, 'PROSPECT', PROSPECT_ID, -10);

function deps(operator = false): RuntimeAuthDeps {
  return {
    isOperator: () => operator,
    findSessionProspectId: async (id) => (id === SESSION ? PROSPECT_ID : null),
    findTeamMemberName: async (id) => (id === PRIYA ? 'Priya Sales' : null),
  };
}

async function rejects(promise: Promise<unknown>, status: number, code?: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError, 'expected an AppError');
    assert.equal(error.statusCode, status);
    if (code) assert.equal(error.code, code);
    return true;
  });
}

describe('runtime route authorisation: rejected callers', () => {
  it('missing credentials are rejected (401)', async () => {
    for (const action of ['start', 'message', 'human-message', 'transcribe', 'end'] as const) {
      await rejects(authorizeRuntime(SESSION, null, action, deps()), 401, 'INVALID_JOIN_KEY');
    }
  });
  it('garbage and tampered keys are rejected (401)', async () => {
    await rejects(authorizeRuntime(SESSION, 'not-a-key', 'message', deps()), 401);
    await rejects(authorizeRuntime(SESSION, `${prospectKey.slice(0, -2)}xx`, 'message', deps()), 401);
  });
  it('an expired key is rejected (401)', async () => {
    await rejects(authorizeRuntime(SESSION, expiredKey, 'message', deps()), 401);
  });
  it("another session's key is rejected (401)", async () => {
    await rejects(authorizeRuntime(SESSION, otherSessionKey, 'message', deps()), 401);
    await rejects(authorizeRuntime(SESSION, otherSessionKey, 'end', deps()), 401);
  });
  it('a prospect key for another prospect of the same session is rejected (401)', async () => {
    await rejects(authorizeRuntime(SESSION, otherProspectKey, 'message', deps()), 401);
  });
  it('wrong role: an expert cannot inject prospect turns or end the demo (403)', async () => {
    await rejects(authorizeRuntime(SESSION, expertKey, 'message', deps()), 403, 'FORBIDDEN');
    await rejects(authorizeRuntime(SESSION, expertKey, 'end', deps()), 403, 'FORBIDDEN');
    await rejects(authorizeRuntime(SESSION, expertKey, 'start', deps()), 403, 'FORBIDDEN');
  });
  it('wrong role: a prospect cannot speak as a teammate (403)', async () => {
    await rejects(authorizeRuntime(SESSION, prospectKey, 'human-message', deps()), 403, 'FORBIDDEN');
  });
  it('AGENT keys are never accepted over HTTP (403)', async () => {
    await rejects(authorizeRuntime(SESSION, agentKey, 'message', deps()), 403);
    await rejects(authorizeRuntime(SESSION, agentKey, 'transcribe', deps()), 403);
  });
  it('a key for a session that no longer exists is rejected (401)', async () => {
    const orphan = '33333333-3333-4333-8333-333333333333';
    await rejects(authorizeRuntime(orphan, key(orphan, 'PROSPECT', PROSPECT_ID), 'message', deps()), 401);
  });
  it('a HUMAN key for a removed team member is rejected (401)', async () => {
    await rejects(authorizeRuntime(SESSION, unknownMemberKey, 'human-message', deps()), 401);
  });
  it('browser live view: no participant key opens it, only the operator (401)', async () => {
    await rejects(authorizeRuntime(SESSION, prospectKey, 'view', deps()), 401, 'OPERATOR_AUTH_REQUIRED');
    await rejects(authorizeRuntime(SESSION, expertKey, 'view', deps()), 401, 'OPERATOR_AUTH_REQUIRED');
    await rejects(authorizeRuntime(SESSION, null, 'view', deps()), 401, 'OPERATOR_AUTH_REQUIRED');
  });
  it('the operator cannot speak as a teammate (human-message is HUMAN-key only)', async () => {
    await rejects(authorizeRuntime(SESSION, null, 'human-message', deps(true)), 401);
  });
});

describe('runtime route authorisation: accepted callers', () => {
  it("the session's prospect may start, talk, transcribe and end", async () => {
    for (const action of ['start', 'message', 'transcribe', 'end'] as const) {
      const caller = await authorizeRuntime(SESSION, prospectKey, action, deps());
      assert.equal(caller.kind, 'PROSPECT');
    }
  });
  it('an invited teammate gets their identity and name from the key and the team table', async () => {
    const caller = await authorizeRuntime(SESSION, expertKey, 'human-message', deps());
    assert.deepEqual(caller.kind === 'HUMAN' && { id: caller.teamMemberId, name: caller.name }, { id: PRIYA, name: 'Priya Sales' });
    assert.equal((await authorizeRuntime(SESSION, expertKey, 'transcribe', deps())).kind, 'HUMAN');
  });
  it('the operator may use every operator action, including the live view', async () => {
    for (const action of ['start', 'message', 'transcribe', 'view', 'end'] as const) {
      assert.equal((await authorizeRuntime(SESSION, null, action, deps(true))).kind, 'OPERATOR');
    }
  });
});

describe('teammate identity spoofing', () => {
  it('a body teamMemberId must match the key; omitting it is fine', async () => {
    const caller = await authorizeRuntime(SESSION, expertKey, 'human-message', deps());
    assert.doesNotThrow(() => assertSameTeamMember(caller, undefined));
    assert.doesNotThrow(() => assertSameTeamMember(caller, PRIYA));
    assert.throws(() => assertSameTeamMember(caller, 'member-arjun'), (e: unknown) => e instanceof AppError && e.statusCode === 403);
  });
  it('non-HUMAN callers cannot pass the teammate check', () => {
    assert.throws(() => assertSameTeamMember({ kind: 'OPERATOR' }, PRIYA), (e: unknown) => e instanceof AppError && e.statusCode === 403);
  });
});
