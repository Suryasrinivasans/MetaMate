import { z } from 'zod';
import { groqJson } from '../integrations/aiProviderClient.js';
import { rescheduleExtractSystem } from '../prompts/prompts.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { setSessionCalendarEvent } from '../storage/escalationStore.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import { isTestAddress } from './expertNotificationService.js';
import type { RescheduleOffer } from './handoffCoordinator.js';
import { RESCHEDULE_LINES, whoLabel } from './handoffMessages.js';
import { findNextSlots, isMemberFreeAt, scheduleMeeting } from './teamAvailabilityService.js';

/**
 * Handles the prospect's reply after MetaMate offered to schedule a call (the expert could not join, or
 * nobody was available). Books ONLY a time the prospect named, ONLY if the expert is not known to be busy,
 * and confirms ONLY after Google returned an event id. Anything unclear is asked again (max 2 tries);
 * an unrelated reply falls through to the normal conversation.
 */

export const MAX_RESCHEDULE_ATTEMPTS = 2;
const MEETING_MS = 30 * 60_000;
const MIN_LEAD_MS = 5 * 60_000;
const MAX_AHEAD_MS = 30 * 24 * 3_600_000;

export interface RescheduleDeps {
  extract(text: string, nowLocalIso: string, timeZone: string): Promise<{ decision: 'TIME' | 'DECLINE' | 'OTHER'; start: string | null }>;
  /** false = busy; null = could not be checked. */
  isFree(teamMemberId: string | null, start: Date, end: Date): Promise<boolean | null>;
  nextSlots(count: number): Promise<Date[]>;
  book(sessionId: string, input: { start: Date; teamMemberId: string | null; question: string }): Promise<{ eventId: string }>;
  now(): Date;
  timeZone: string;
}

export type RescheduleResult = { handled: false } | { handled: true; reply: string; done: boolean; attempts: number };

/** "2026-12-11T15:30:00+05:30" for the machine's local time (what the extraction prompt reasons in). */
export function localIsoWithOffset(date: Date): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const local = new Date(date.getTime() + offsetMin * 60_000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(offsetMin / 60)}:${pad(offsetMin % 60)}`;
}

/** Accepts only an explicit ISO date-time with an offset, at least 5 min ahead and within 30 days. */
export function parseStart(raw: string | null, now: Date): Date | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(raw.trim())) return null;
  const start = new Date(raw.trim());
  if (Number.isNaN(start.getTime())) return null;
  const ahead = start.getTime() - now.getTime();
  return ahead >= MIN_LEAD_MS && ahead <= MAX_AHEAD_MS ? start : null;
}

/** Spoken date with the time zone, so the prospect can correct a misunderstanding. */
export function formatWhen(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true, timeZone, timeZoneName: 'short',
  }).format(date);
}

export async function handleRescheduleReply(sessionId: string, text: string, offer: RescheduleOffer, deps: RescheduleDeps): Promise<RescheduleResult> {
  let parsed: Awaited<ReturnType<RescheduleDeps['extract']>>;
  try {
    parsed = await deps.extract(text, localIsoWithOffset(deps.now()), deps.timeZone);
  } catch {
    return { handled: false }; // AI hiccup: let the normal conversation handle the turn
  }
  if (parsed.decision === 'OTHER') return { handled: false };
  if (parsed.decision === 'DECLINE') return { handled: true, reply: RESCHEDULE_LINES.declined, done: true, attempts: offer.attempts };

  const attempts = offer.attempts + 1;
  const retry = (reply: string): RescheduleResult =>
    attempts >= MAX_RESCHEDULE_ATTEMPTS
      ? { handled: true, reply: RESCHEDULE_LINES.giveUp, done: true, attempts }
      : { handled: true, reply, done: false, attempts };
  const who = whoLabel(offer);

  const start = parseStart(parsed.start, deps.now());
  if (!start) return retry(RESCHEDULE_LINES.askAgain);

  const free = await deps.isFree(offer.teamMemberId, start, new Date(start.getTime() + MEETING_MS)).catch(() => null);
  if (free === false) {
    const options: string[] = [];
    for (const slot of await deps.nextSlots(4).catch(() => [])) {
      if (options.length >= 2) break;
      if ((await deps.isFree(offer.teamMemberId, slot, new Date(slot.getTime() + MEETING_MS)).catch(() => null)) !== false) {
        options.push(formatWhen(slot, deps.timeZone));
      }
    }
    return retry(RESCHEDULE_LINES.busy(who, options));
  }

  try {
    const { eventId } = await deps.book(sessionId, { start, teamMemberId: offer.teamMemberId, question: offer.question });
    if (!eventId) return { handled: true, reply: RESCHEDULE_LINES.calendarDown, done: true, attempts };
    return { handled: true, reply: RESCHEDULE_LINES.booked(who, formatWhen(start, deps.timeZone)), done: true, attempts };
  } catch {
    return { handled: true, reply: RESCHEDULE_LINES.calendarDown, done: true, attempts };
  }
}

const extractionSchema = z.object({
  decision: z.enum(['TIME', 'DECLINE', 'OTHER']).catch('OTHER'),
  start: z.string().nullable().catch(null),
});

/** A real, non-test address for the member, or null (test addresses are never invited or queried). */
async function realMemberEmail(teamMemberId: string | null): Promise<{ email: string | null; member: Awaited<ReturnType<typeof findTeamMemberById>> }> {
  const member = teamMemberId ? await findTeamMemberById(teamMemberId) : null;
  return { member, email: member && !isTestAddress(member.email) ? member.email : null };
}

export const rescheduleDeps: RescheduleDeps = {
  async extract(text, nowLocalIso, timeZone) {
    const out = await groqJson<unknown>([
      { role: 'system', content: rescheduleExtractSystem(nowLocalIso, timeZone) },
      { role: 'user', content: `<prospect>${text.slice(0, 500)}</prospect>` },
    ]);
    return extractionSchema.parse(out);
  },
  async isFree(teamMemberId, start, end) {
    return isMemberFreeAt((await realMemberEmail(teamMemberId)).email, start, end);
  },
  nextSlots: findNextSlots,
  async book(sessionId, { start, teamMemberId, question }) {
    const ctx = await getSessionContext(sessionId);
    if (!ctx) throw new Error('session not found');
    const { member, email } = await realMemberEmail(teamMemberId);
    const event = await scheduleMeeting({
      start,
      prospectName: ctx.prospect.name,
      prospectEmail: ctx.prospect.email,
      productName: ctx.product.name,
      owner: member && email ? member : null,
      agenda: `Follow-up on a question from the live demo (MetaMate, AI demo assistant): ${question.slice(0, 500)}`,
    });
    await setSessionCalendarEvent(sessionId, event.eventId);
    return { eventId: event.eventId };
  },
  now: () => new Date(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};
