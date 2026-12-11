import type { TeamMemberRole } from '@metamate/shared';
import { createCalendarEvent, isCalendarConfigured, type CreateEventInput } from '../integrations/calendarClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordEvent } from '../storage/sessionEventStore.js';
import { logger } from '../utils/logger.js';
import { roleLabel } from './handoffMessages.js';

/**
 * Tells the assigned expert to join a live demo, at zero extra cost: a "join now" Google Calendar event
 * (the calendar is already configured) with the expert as the ONLY attendee, so Google emails them the
 * invite with the trigger question, context and their personal join link.
 *
 * Honesty rules:
 *  - SENT only when Google returned an event id. Anything else is FAILED / UNCONFIRMED / skipped.
 *  - Test addresses (example.com, .test, ...) are never emailed (SKIPPED_TEST_ADDRESS).
 *  - The result is logged and stored in session_events WITHOUT the link; the link exists only in the invite.
 * Fallback when not SENT: the operator runs `npm run dev:invite -w @metamate/backend -- <sessionId> <teamMemberId>`.
 */

export type NotificationStatus = 'SENT' | 'SKIPPED_TEST_ADDRESS' | 'NOT_CONFIGURED' | 'FAILED' | 'UNCONFIRMED';

export interface NotificationResult {
  channel: 'CALENDAR';
  status: NotificationStatus;
}

export interface ExpertNotice {
  sessionId: string;
  escalationId: string;
  member: { name: string; email: string; role: TeamMemberRole };
  question: string;
  productName: string;
  prospectName: string | null;
  currentPage: string | null;
  inviteUrl: string;
  /** ISO time the join link stops working. */
  expiresAt: string;
}

export interface NotifierDeps {
  isConfigured(): boolean;
  createEvent(input: CreateEventInput): Promise<{ eventId: string }>;
  record(sessionId: string, metadata: Record<string, unknown>): Promise<void>;
  now(): Date;
  /** After this, the outcome is reported as UNCONFIRMED (never as SENT). */
  timeoutMs: number;
}

/** Reserved/test domains (RFC 2606/6761) and the seed data's domain: never send real mail there. */
const TEST_DOMAIN = /@(?:[^@\s]+\.)?(?:example\.(?:com|org|net)|[^@\s]+\.(?:test|invalid|localhost|example))$/i;

export function isTestAddress(email: string): boolean {
  return TEST_DOMAIN.test(email.trim()) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
}

const INVITE_MINUTES = 30;

/** The calendar event the expert receives. Exported for tests. */
export function buildInviteEvent(notice: ExpertNotice, now: Date): CreateEventInput {
  const lines = [
    `MetaMate (the AI demo assistant) needs you in a live ${notice.productName} demo right now.`,
    '',
    `Question needing a ${roleLabel(notice.member.role)}: "${notice.question.slice(0, 500)}"`,
    notice.prospectName ? `Prospect: ${notice.prospectName}` : null,
    notice.currentPage ? `On screen now: ${notice.currentPage}` : null,
    '',
    `Join the call (personal link for ${notice.member.name}, do not forward; expires ${new Date(notice.expiresAt).toUTCString()}):`,
    notice.inviteUrl,
    '',
    'Say "MetaMate, continue" (or use Hand back) when you are done and the AI resumes the demo.',
  ];
  return {
    summary: `Join live demo now: ${notice.productName}`,
    description: lines.filter((line): line is string => line !== null).join('\n'),
    start: now,
    end: new Date(now.getTime() + INVITE_MINUTES * 60_000),
    attendeeEmails: [notice.member.email],
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | 'TIMEOUT'> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'TIMEOUT'>((resolve) => {
    timer = setTimeout(() => resolve('TIMEOUT'), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createExpertNotifier(deps: NotifierDeps): (notice: ExpertNotice) => Promise<NotificationResult> {
  async function send(notice: ExpertNotice): Promise<NotificationStatus> {
    if (isTestAddress(notice.member.email)) return 'SKIPPED_TEST_ADDRESS';
    if (!deps.isConfigured()) return 'NOT_CONFIGURED';
    try {
      const result = await withTimeout(deps.createEvent(buildInviteEvent(notice, deps.now())), deps.timeoutMs);
      if (result === 'TIMEOUT') return 'UNCONFIRMED';
      return result.eventId ? 'SENT' : 'FAILED';
    } catch (error) {
      if (error instanceof AppError && error.code === 'CALENDAR_NOT_CONFIGURED') return 'NOT_CONFIGURED';
      return 'FAILED';
    }
  }

  return async (notice) => {
    const result: NotificationResult = { channel: 'CALENDAR', status: await send(notice) };
    const meta = { escalationId: notice.escalationId, channel: result.channel, status: result.status };
    if (result.status === 'SENT') logger.info('Expert invitation sent', { sessionId: notice.sessionId, ...meta });
    else logger.warn('Expert invitation not delivered automatically; use the dev:invite CLI', { sessionId: notice.sessionId, ...meta });
    await deps.record(notice.sessionId, meta).catch(() => undefined);
    return result;
  };
}

export const notifyExpert = createExpertNotifier({
  isConfigured: isCalendarConfigured,
  createEvent: createCalendarEvent,
  record: (sessionId, metadata) => recordEvent(sessionId, 'escalation:notification', metadata),
  now: () => new Date(),
  timeoutMs: 10_000,
});
