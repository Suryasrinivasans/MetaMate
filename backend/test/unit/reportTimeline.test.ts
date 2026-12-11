import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { timelineEntry } from '../../src/services/reportService.js';
import type { SessionEventRow } from '../../src/storage/schema.js';

const event = (eventType: string, metadata: Record<string, unknown>): SessionEventRow => ({
  id: 'e1',
  sessionId: 's1',
  eventType,
  metadata,
  createdAt: new Date('2026-12-11T10:00:00Z'),
});

describe('call report timeline', () => {
  it('never exposes events that carry provider URLs or invite details', () => {
    assert.equal(timelineEntry(event('browser:ready', { screenShare: { mode: 'LIVE_VIEW_FALLBACK', liveViewUrl: 'https://secret.example/live' } })), null);
    assert.equal(timelineEntry(event('escalation:notification', { status: 'SENT', joinUrl: 'https://app/join/x#invite=k' })), null);
    assert.equal(timelineEntry(event('schedule:invite', { prospect: 'SENT' })), null);
    assert.equal(timelineEntry(event('unknown:thing', { a: 1 })), null);
  });

  it('labels allowlisted events from known fields only', () => {
    const e = timelineEntry(event('escalation:assigned', { assignee: { name: 'Arjun Analyst', email: 'a@x.com' }, escalation: {} }));
    assert.deepEqual(e, { at: '2026-12-11T10:00:00.000Z', kind: 'handoff', label: 'Arjun Analyst was invited' });
    assert.equal(timelineEntry(event('prospect:feedback', { rating: 4, recapEmail: 'p@x.com' }))?.label, 'Prospect rated the demo 4/5');
    assert.equal(timelineEntry(event('browser:action-completed', { description: 'Opened the Login page', state: { currentUrl: 'https://p' } }))?.label, 'Opened the Login page');
  });
});

describe('call report timeline (flat stored shape)', () => {
  it('reads the escalation service flat record', () => {
    assert.equal(timelineEntry(event('escalation:requested', { category: 'PRICING', escalationId: 'x' }))?.label, 'Asked for a person (Pricing)');
    assert.equal(timelineEntry(event('escalation:assigned', { teamMemberName: 'Priya Sales', teamMemberId: 'x' }))?.label, 'Priya Sales was invited');
  });
});
