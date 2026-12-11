import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import { AppError } from '../../src/middleware/errorHandler.js';
import { requireStaff, staffFromRequest } from '../../src/middleware/auth.js';
import { signJoinGrant, verifyJoinGrant } from '../../src/utils/sessionJoinToken.js';
import { signStaffToken, verifyStaffToken } from '../../src/utils/staffToken.js';

/** Tokens are signed in-process (dev secret or SESSION_JOIN_SECRET); nothing leaves the machine. */
const admin = signStaffToken({ role: 'ADMIN', teamMemberId: null, name: 'Sri', email: 'sri@example.com' });
const support = signStaffToken({ role: 'SUPPORT', teamMemberId: 'member-priya', name: 'Priya', email: 'priya@example.com' });
const expired = signStaffToken({ role: 'ADMIN', teamMemberId: null, name: 'Sri', email: 'sri@example.com' }, -10);
const prospectKey = signJoinGrant({ sessionId: 's1', role: 'PROSPECT', subject: 'p1', name: 'Pat' }, 600);

const req = (token?: string) => ({ headers: token ? { authorization: `Bearer ${token}` } : {}, body: {} }) as unknown as Request;

function runGuard(token: string | undefined, ...roles: Parameters<typeof requireStaff>): { status: number | null } {
  const res = { locals: {} as Record<string, unknown> };
  let passed = false;
  try {
    requireStaff(...roles)(req(token), res as never, () => {
      passed = true;
    });
  } catch (error) {
    if (error instanceof AppError) return { status: error.statusCode };
    throw error;
  }
  return { status: passed ? null : -1 };
}

describe('staff tokens', () => {
  it('round-trips the role and team member', () => {
    const claims = verifyStaffToken(support);
    assert.equal(claims?.role, 'SUPPORT');
    assert.equal(claims?.teamMemberId, 'member-priya');
  });
  it('rejects expired, tampered and garbage tokens', () => {
    assert.equal(verifyStaffToken(expired), null);
    assert.equal(verifyStaffToken(`${admin.slice(0, -2)}xx`), null);
    assert.equal(verifyStaffToken('mms1.abc.def'), null);
  });
  it('a join key is never a staff token, and a staff token is never a join key', () => {
    assert.equal(verifyStaffToken(prospectKey), null);
    assert.equal(verifyJoinGrant(admin), null);
  });
  it('a SUPPORT token without a team member is rejected', () => {
    const forged = signStaffToken({ role: 'SUPPORT', teamMemberId: null, name: 'X', email: 'x@example.com' });
    assert.equal(verifyStaffToken(forged), null);
  });
});

describe('requireStaff guard', () => {
  it('no token → 401', () => assert.equal(runGuard(undefined, 'ADMIN').status, 401));
  it('expired token → 401', () => assert.equal(runGuard(expired, 'ADMIN').status, 401));
  it('prospect join key is not staff → 401', () => assert.equal(runGuard(prospectKey, 'ADMIN').status, 401));
  it('support on an admin route → 403', () => assert.equal(runGuard(support, 'ADMIN').status, 403));
  it('admin on an admin route → passes', () => assert.equal(runGuard(admin, 'ADMIN').status, null));
  it('support on a shared route → passes', () => assert.equal(runGuard(support, 'ADMIN', 'SUPPORT').status, null));
  it('staffFromRequest ignores join keys', () => assert.equal(staffFromRequest(req(prospectKey)), null));
});
