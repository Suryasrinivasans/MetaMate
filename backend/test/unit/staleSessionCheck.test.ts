import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STALE_AFTER_MS, checkStale } from '../../src/services/staleSessionCheck.js';

const now = new Date('2026-12-11T12:00:00Z');
const old = { updatedAt: new Date(now.getTime() - STALE_AFTER_MS - 1) };
const recent = { updatedAt: new Date(now.getTime() - 60_000) };

test('stale session: old and its room is missing or empty', () => {
  assert.deepEqual(checkStale(old, { exists: false, participants: [] }, now), { stale: true, reason: 'ROOM_MISSING' });
  assert.deepEqual(checkStale(old, { exists: true, participants: [] }, now), { stale: true, reason: 'ROOM_EMPTY' });
});

test('never stale while anyone (agent, prospect or expert) is in the room', () => {
  assert.deepEqual(checkStale(old, { exists: true, participants: ['agent-123'] }, now), { stale: false, reason: 'PARTICIPANTS_PRESENT' });
  assert.deepEqual(checkStale(old, { exists: true, participants: ['prospect-1'] }, now), { stale: false, reason: 'PARTICIPANTS_PRESENT' });
});

test('age alone never makes a session stale; recent sessions are kept', () => {
  assert.deepEqual(checkStale(recent, { exists: false, participants: [] }, now), { stale: false, reason: 'RECENT' });
});
