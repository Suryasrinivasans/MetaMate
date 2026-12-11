import type { TeamMemberRole } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { createCalendarEvent, getBusyIntervals, isCalendarConfigured } from '../integrations/calendarClient.js';
import { listTeamMembers } from '../storage/escalationStore.js';
import type { TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';

const MEETING_MINUTES = 30;

export interface OwnerChoice {
  member: TeamMemberRow | null;
  /** How availability was determined; 'status-only' means calendar was not consulted. */
  basis: 'calendar' | 'status-only' | 'none';
}

function overlaps(busy: { start: string; end: string }[], start: Date, end: Date): boolean {
  return busy.some((b) => new Date(b.start) < end && new Date(b.end) > start);
}

/**
 * Candidate order: the demo's standby Support person first (when AVAILABLE), then AVAILABLE members with
 * the required role, then AVAILABLE SALES as the fallback. Pure, for testing.
 */
export function orderCandidates(members: TeamMemberRow[], role: TeamMemberRole, preferredMemberId?: string | null): TeamMemberRow[] {
  const available = members.filter((m) => m.availabilityStatus === 'AVAILABLE');
  const preferred = preferredMemberId ? available.filter((m) => m.id === preferredMemberId) : [];
  const rest = available.filter((m) => m.id !== preferredMemberId);
  return [...preferred, ...rest.filter((m) => m.role === role), ...rest.filter((m) => m.role !== role && m.role === 'SALES')];
}

/** Picks the first candidate (see orderCandidates) who is free on their calendar right now. */
export async function pickOwnerNow(role: TeamMemberRole, preferredMemberId?: string | null): Promise<OwnerChoice> {
  const ordered = orderCandidates(await listTeamMembers(), role, preferredMemberId);
  if (ordered.length === 0) return { member: null, basis: 'none' };

  if (!isCalendarConfigured()) return { member: ordered[0] ?? null, basis: 'status-only' };

  const now = new Date();
  const end = new Date(now.getTime() + MEETING_MINUTES * 60_000);
  try {
    const busy = await getBusyIntervals(now, end, ordered.map((m) => m.email));
    for (const member of ordered) {
      if (!overlaps(busy[member.email] ?? [], now, end)) return { member, basis: 'calendar' };
    }
    return { member: null, basis: 'calendar' };
  } catch (error) {
    // Calendars of other users may not be readable with our token: degrade to status only, and say so.
    logger.warn('Calendar check failed; using availability status only', {
      error: error instanceof Error ? error.message : String(error),
    });
    return { member: ordered[0] ?? null, basis: 'status-only' };
  }
}

/**
 * Is the window free on the demo calendar and (when given) the expert's own calendar?
 * null = could not be checked (calendar not configured or not readable); callers must not claim either way.
 */
export async function isMemberFreeAt(memberEmail: string | null, start: Date, end: Date): Promise<boolean | null> {
  if (!isCalendarConfigured()) return null;
  const calendars = [environment.google.calendarId, ...(memberEmail ? [memberEmail] : [])];
  try {
    const busy = await getBusyIntervals(start, end, calendars);
    return !calendars.some((id) => overlaps(busy[id] ?? [], start, end));
  } catch {
    return null;
  }
}

/** Next free 30-minute slots (top of hour, 09:00-17:00 UTC, weekdays) on the demo calendar. */
export async function findNextSlots(count = 3): Promise<Date[]> {
  const from = new Date();
  from.setUTCMinutes(0, 0, 0);
  from.setUTCHours(from.getUTCHours() + 1);
  const to = new Date(from.getTime() + 7 * 24 * 3_600_000);
  const busy = isCalendarConfigured() ? Object.values(await getBusyIntervals(from, to))[0] ?? [] : [];

  const slots: Date[] = [];
  for (let t = new Date(from); t < to && slots.length < count; t = new Date(t.getTime() + 3_600_000)) {
    const day = t.getUTCDay();
    const hour = t.getUTCHours();
    if (day === 0 || day === 6 || hour < 9 || hour >= 17) continue;
    if (!overlaps(busy, t, new Date(t.getTime() + MEETING_MINUTES * 60_000))) slots.push(new Date(t));
  }
  return slots;
}

export async function scheduleMeeting(input: {
  start: Date;
  prospectName: string;
  prospectEmail: string;
  productName: string;
  owner: TeamMemberRow | null;
  agenda: string;
}): Promise<{ eventId: string; htmlLink: string | null }> {
  return createCalendarEvent({
    summary: `${input.productName} follow-up with ${input.prospectName}`,
    description: input.agenda,
    start: input.start,
    end: new Date(input.start.getTime() + MEETING_MINUTES * 60_000),
    attendeeEmails: [input.prospectEmail, ...(input.owner ? [input.owner.email] : [])],
  });
}
