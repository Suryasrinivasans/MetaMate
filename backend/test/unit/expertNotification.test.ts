import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CreateEventInput } from '../../src/integrations/calendarClient.js';
import { AppError } from '../../src/middleware/errorHandler.js';
import {
  buildInviteEvent,
  createExpertNotifier,
  isTestAddress,
  type ExpertNotice,
  type NotifierDeps,
} from '../../src/services/expertNotificationService.js';

const now = new Date('2026-12-11T10:00:00Z');
const INVITE_URL = 'http://localhost:5173/join/session-1#invite=mmj1.SECRET.SIG';
const notice: ExpertNotice = {
  sessionId: 'session-1',
  escalationId: 'esc-1',
  member: { name: 'Priya', email: 'priya@team-inbox.dev', role: 'SALES' },
  question: 'Can I get a 30% discount for 200 seats?',
  productName: 'Acme CRM',
  prospectName: 'Pat',
  currentPage: 'Deals',
  inviteUrl: INVITE_URL,
  expiresAt: '2026-12-11T10:30:00.000Z',
};

/** Calendar fully mocked: nothing is sent to Google or to any mailbox. */
function notifier(overrides: Partial<NotifierDeps> = {}) {
  const events: CreateEventInput[] = [];
  const records: Array<Record<string, unknown>> = [];
  const deps: NotifierDeps = {
    isConfigured: () => true,
    createEvent: async (input) => {
      events.push(input);
      return { eventId: 'evt-1' };
    },
    record: async (_sessionId, metadata) => {
      records.push(metadata);
    },
    now: () => now,
    timeoutMs: 50,
    ...overrides,
  };
  return { notify: createExpertNotifier(deps), events, records };
}

describe('expert notification (calendar invite, mocked)', () => {
  it('SENT: one event, only the expert invited, with question, context and the personal join link', async () => {
    const { notify, events } = notifier();
    assert.deepEqual(await notify(notice), { channel: 'CALENDAR', status: 'SENT' });
    assert.equal(events.length, 1);
    const event = events[0]!;
    assert.deepEqual(event.attendeeEmails, ['priya@team-inbox.dev']);
    assert.match(event.summary, /Join live demo now: Acme CRM/);
    assert.match(event.description ?? '', /30% discount for 200 seats/);
    assert.match(event.description ?? '', /On screen now: Deals/);
    assert.ok(event.description?.includes(INVITE_URL));
    assert.match(event.description ?? '', /AI demo assistant/);
    assert.equal(event.start.getTime(), now.getTime());
  });

  it('the recorded outcome never contains the join link', async () => {
    const { notify, records } = notifier();
    await notify(notice);
    assert.deepEqual(records, [{ escalationId: 'esc-1', channel: 'CALENDAR', status: 'SENT' }]);
    assert.equal(JSON.stringify(records).includes('SECRET'), false);
  });

  it('test addresses are never emailed', async () => {
    const { notify, events } = notifier();
    for (const email of ['priya.sales@example.com', 'a@mail.example.org', 'x@demo.test', 'y@foo.invalid', 'z@localhost', 'not-an-email']) {
      assert.equal((await notify({ ...notice, member: { ...notice.member, email } })).status, 'SKIPPED_TEST_ADDRESS', email);
    }
    assert.equal(events.length, 0);
  });

  it('calendar not configured: NOT_CONFIGURED, nothing sent', async () => {
    const { notify, events } = notifier({ isConfigured: () => false });
    assert.equal((await notify(notice)).status, 'NOT_CONFIGURED');
    assert.equal(events.length, 0);
  });

  it('calendar error: FAILED, not reported as delivered, does not throw', async () => {
    const { notify, records } = notifier({
      createEvent: async () => {
        throw new AppError(502, 'CALENDAR_ERROR', 'Could not create the calendar event');
      },
    });
    assert.equal((await notify(notice)).status, 'FAILED');
    assert.equal(records[0]?.['status'], 'FAILED');
  });

  it('no answer in time: UNCONFIRMED, never SENT', async () => {
    const { notify } = notifier({ createEvent: () => new Promise(() => undefined) });
    assert.equal((await notify(notice)).status, 'UNCONFIRMED');
  });

  it('a failing event store does not break notification', async () => {
    const { notify } = notifier({ record: async () => Promise.reject(new Error('db down')) });
    assert.equal((await notify(notice)).status, 'SENT');
  });

  it('real addresses are not mistaken for test addresses', () => {
    for (const email of ['priya@acme.io', 'sales@examples.com', 'ops@contest.dev']) assert.equal(isTestAddress(email), false, email);
  });

  it('the event ends after the invite window and omits missing context', () => {
    const event = buildInviteEvent({ ...notice, prospectName: null, currentPage: null }, now);
    assert.equal(event.end.getTime() - event.start.getTime(), 30 * 60_000);
    assert.doesNotMatch(event.description ?? '', /Prospect:|On screen now:/);
  });
});
