import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatWhen,
  handleRescheduleReply,
  parseStart,
  type RescheduleDeps,
} from '../../src/services/followUpScheduler.js';
import type { RescheduleOffer } from '../../src/services/handoffCoordinator.js';
import { RESCHEDULE_LINES } from '../../src/services/handoffMessages.js';

const now = new Date('2026-12-11T10:00:00Z');
const TZ = 'Asia/Kolkata';
const offer: RescheduleOffer = { escalationId: 'esc-1', question: 'Can I get 30% off?', role: 'SALES', teamMemberId: 'member-priya', teamMemberName: 'Priya', attempts: 0 };
const TOMORROW_3PM = '2026-12-12T15:00:00+05:30';

/** Calendar and AI fully mocked: nothing is booked or sent. */
function deps(overrides: Partial<RescheduleDeps> = {}) {
  const booked: Array<{ start: Date; teamMemberId: string | null; question: string }> = [];
  const d: RescheduleDeps = {
    extract: async () => ({ decision: 'TIME', start: TOMORROW_3PM }),
    isFree: async () => true,
    nextSlots: async () => [new Date('2026-12-14T09:00:00Z'), new Date('2026-12-14T10:00:00Z'), new Date('2026-12-14T11:00:00Z')],
    book: async (_sessionId, input) => {
      booked.push(input);
      return { eventId: 'evt-1' };
    },
    now: () => now,
    timeZone: TZ,
    ...overrides,
  };
  return { d, booked };
}

describe('reschedule after nobody could join (mocked calendar + AI)', () => {
  it('books the time the prospect named with the same expert, and confirms with time zone', async () => {
    const { d, booked } = deps();
    const result = await handleRescheduleReply('s1', 'Tomorrow at 3 pm works', offer, d);
    assert.equal(booked.length, 1);
    assert.equal(booked[0]!.start.toISOString(), new Date(TOMORROW_3PM).toISOString());
    assert.equal(booked[0]!.teamMemberId, 'member-priya');
    assert.equal(booked[0]!.question, offer.question);
    assert.deepEqual(result, { handled: true, done: true, attempts: 1, reply: RESCHEDULE_LINES.booked('Priya', formatWhen(new Date(TOMORROW_3PM), TZ)) });
    assert.match(formatWhen(new Date(TOMORROW_3PM), TZ), /Saturday 12 December.*3:00\s?pm.*(IST|GMT\+5:30)/i);
  });

  it('with no named expert it books with the role team', async () => {
    const { d } = deps();
    const result = await handleRescheduleReply('s1', 'tomorrow 3pm', { ...offer, teamMemberId: null, teamMemberName: null }, d);
    assert.ok(result.handled && /call with our sales team/.test(result.reply));
  });

  it('expert busy: offers only free alternatives and keeps the offer open', async () => {
    const busyAt = new Set([new Date(TOMORROW_3PM).getTime(), new Date('2026-12-14T09:00:00Z').getTime()]);
    const { d, booked } = deps({ isFree: async (_id, start) => !busyAt.has(start.getTime()) });
    const result = await handleRescheduleReply('s1', 'tomorrow 3pm', offer, d);
    assert.equal(booked.length, 0);
    assert.ok(result.handled);
    assert.equal(result.done, false);
    assert.match(result.reply, /Priya isn't free then/);
    assert.ok(result.reply.includes(formatWhen(new Date('2026-12-14T10:00:00Z'), TZ)));
    assert.ok(!result.reply.includes(formatWhen(new Date('2026-12-14T09:00:00Z'), TZ)));
  });

  it('a vague or missing time is asked again, then gives up after two tries without booking', async () => {
    const { d, booked } = deps({ extract: async () => ({ decision: 'TIME', start: null }) });
    const first = await handleRescheduleReply('s1', 'sometime next week', offer, d);
    assert.deepEqual(first, { handled: true, reply: RESCHEDULE_LINES.askAgain, done: false, attempts: 1 });
    const second = await handleRescheduleReply('s1', 'whenever', { ...offer, attempts: 1 }, d);
    assert.deepEqual(second, { handled: true, reply: RESCHEDULE_LINES.giveUp, done: true, attempts: 2 });
    assert.equal(booked.length, 0);
  });

  it('a past time is not booked', async () => {
    const { d, booked } = deps({ extract: async () => ({ decision: 'TIME', start: '2026-12-10T15:00:00+05:30' }) });
    const result = await handleRescheduleReply('s1', 'yesterday 3pm', offer, d);
    assert.equal(booked.length, 0);
    assert.ok(result.handled && result.reply === RESCHEDULE_LINES.askAgain);
  });

  it('decline: notes the question, books nothing', async () => {
    const { d, booked } = deps({ extract: async () => ({ decision: 'DECLINE', start: null }) });
    assert.deepEqual(await handleRescheduleReply('s1', 'no thanks', offer, d), { handled: true, reply: RESCHEDULE_LINES.declined, done: true, attempts: 0 });
    assert.equal(booked.length, 0);
  });

  it('an unrelated reply or an AI failure goes back to the normal conversation', async () => {
    assert.deepEqual(await handleRescheduleReply('s1', 'show me reports', offer, deps({ extract: async () => ({ decision: 'OTHER', start: null }) }).d), { handled: false });
    assert.deepEqual(await handleRescheduleReply('s1', 'x', offer, deps({ extract: async () => Promise.reject(new Error('groq down')) }).d), { handled: false });
  });

  it('calendar failure is reported honestly, never as booked', async () => {
    const thrown = await handleRescheduleReply('s1', 'tomorrow 3pm', offer, deps({ book: async () => Promise.reject(new Error('502')) }).d);
    assert.ok(thrown.handled && thrown.reply === RESCHEDULE_LINES.calendarDown && thrown.done);
    const empty = await handleRescheduleReply('s1', 'tomorrow 3pm', offer, deps({ book: async () => ({ eventId: '' }) }).d);
    assert.ok(empty.handled && empty.reply === RESCHEDULE_LINES.calendarDown);
  });

  it('availability that cannot be checked does not block booking (the booking itself must succeed)', async () => {
    const { d, booked } = deps({ isFree: async () => null });
    await handleRescheduleReply('s1', 'tomorrow 3pm', offer, d);
    assert.equal(booked.length, 1);
  });

  it('parseStart accepts only explicit offset times within 30 days', () => {
    assert.ok(parseStart(TOMORROW_3PM, now));
    assert.ok(parseStart('2026-12-12T09:30:00Z', now));
    assert.equal(parseStart('2026-12-12T15:00:00', now), null, 'no offset');
    assert.equal(parseStart('tomorrow', now), null);
    assert.equal(parseStart('2026-12-11T10:02:00Z', now), null, 'less than 5 minutes ahead');
    assert.equal(parseStart('2027-02-01T10:00:00Z', now), null, 'more than 30 days ahead');
  });
});
