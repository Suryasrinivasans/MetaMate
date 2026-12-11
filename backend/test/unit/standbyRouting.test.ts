import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TeamMemberRow } from '../../src/storage/schema.js';
import { orderCandidates } from '../../src/services/teamAvailabilityService.js';

const member = (id: string, role: TeamMemberRow['role'], availabilityStatus: TeamMemberRow['availabilityStatus'] = 'AVAILABLE'): TeamMemberRow => ({
  id,
  name: id,
  email: `${id}@example.com`,
  role,
  availabilityStatus,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const team = [member('sam', 'SALES'), member('ana', 'ACCOUNT_MANAGER'), member('pia', 'PRODUCT_SPECIALIST'), member('off', 'ACCOUNT_MANAGER', 'OFFLINE')];

describe('escalation candidate order', () => {
  it('routes by role, then falls back to sales', () => {
    assert.deepEqual(orderCandidates(team, 'ACCOUNT_MANAGER').map((m) => m.id), ['ana', 'sam']);
  });
  it('puts the available standby person first, even for another topic', () => {
    assert.deepEqual(orderCandidates(team, 'ACCOUNT_MANAGER', 'pia').map((m) => m.id), ['pia', 'ana', 'sam']);
  });
  it('ignores a standby person who is not available', () => {
    assert.deepEqual(orderCandidates(team, 'ACCOUNT_MANAGER', 'off').map((m) => m.id), ['ana', 'sam']);
  });
  it('does not list the standby person twice', () => {
    assert.deepEqual(orderCandidates(team, 'ACCOUNT_MANAGER', 'ana').map((m) => m.id), ['ana', 'sam']);
  });
});
