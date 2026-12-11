import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../../src/middleware/errorHandler.js';
import { authorizeJoinKey } from '../../src/services/escalationAuth.js';
import { signJoinGrant } from '../../src/utils/sessionJoinToken.js';

/** Keys are signed in-process (dev secret or SESSION_JOIN_SECRET); nothing leaves the machine. */
const SESSION = 'session-a';
const prospectKey = signJoinGrant({ sessionId: SESSION, role: 'PROSPECT', subject: 'prospect-1', name: 'Pat' }, 600);
const expertKey = signJoinGrant({ sessionId: SESSION, role: 'HUMAN', subject: 'member-priya', name: 'Priya' }, 600);
const otherExpertKey = signJoinGrant({ sessionId: SESSION, role: 'HUMAN', subject: 'member-arjun', name: 'Arjun' }, 600);
const otherSessionExpertKey = signJoinGrant({ sessionId: 'session-b', role: 'HUMAN', subject: 'member-priya', name: 'Priya' }, 600);
const expiredExpertKey = signJoinGrant({ sessionId: SESSION, role: 'HUMAN', subject: 'member-priya', name: 'Priya' }, -10);

function rejects(fn: () => unknown, status: number): void {
  assert.throws(fn, (error: unknown) => error instanceof AppError && error.statusCode === status);
}

const expert = { sessionId: SESSION, roles: ['HUMAN'] as const, assignedTeamMemberId: 'member-priya' };

describe('escalation authorisation with join keys', () => {
  it('the assigned expert key is accepted', () => {
    assert.equal(authorizeJoinKey(expertKey, expert).subject, 'member-priya');
  });
  it('another teammate cannot act on this escalation', () => rejects(() => authorizeJoinKey(otherExpertKey, expert), 403));
  it('a key for another session is rejected', () => rejects(() => authorizeJoinKey(otherSessionExpertKey, expert), 401));
  it('an expired key is rejected', () => rejects(() => authorizeJoinKey(expiredExpertKey, expert), 401));
  it('a tampered key is rejected', () => rejects(() => authorizeJoinKey(`${expertKey.slice(0, -2)}xx`, expert), 401));
  it('garbage is rejected', () => rejects(() => authorizeJoinKey('not-a-key', expert), 401));
  it('the prospect cannot retrieve the expert handoff', () => rejects(() => authorizeJoinKey(prospectKey, expert), 403));
  it('an unassigned escalation accepts no expert key', () => {
    rejects(() => authorizeJoinKey(expertKey, { ...expert, assignedTeamMemberId: null }), 403);
  });
  it('the session prospect may request escalation; another prospect may not', () => {
    const prospect = { sessionId: SESSION, roles: ['PROSPECT'] as const, prospectId: 'prospect-1' };
    assert.equal(authorizeJoinKey(prospectKey, prospect).role, 'PROSPECT');
    rejects(() => authorizeJoinKey(prospectKey, { ...prospect, prospectId: 'prospect-2' }), 401);
    rejects(() => authorizeJoinKey(expertKey, prospect), 403);
  });
});
