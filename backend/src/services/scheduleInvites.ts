import type { InviteDeliveryStatus, Prospect } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { createCalendarEvent, isCalendarConfigured } from '../integrations/calendarClient.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { setSessionCalendarEvent } from '../storage/escalationStore.js';
import { recordEvent } from '../storage/sessionEventStore.js';
import type { TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';
import { isTestAddress } from './expertNotificationService.js';

/**
 * Calendar invites for a scheduled demo (Google Calendar sends the emails). Two separate events so the
 * prospect's personal link is never sent to anyone else:
 *  - prospect: their own join link;
 *  - support: a link to their MetaMate dashboard (they join through it, with their own sign-in).
 * Each status is reported exactly as it happened; nothing is reported as SENT unless the API accepted it.
 */
export async function sendScheduleInvites(input: {
  sessionId: string;
  prospect: Prospect;
  standby: TeamMemberRow | null;
  prospectJoinUrl: string;
  scheduledFor: Date;
  durationMinutes: number;
}): Promise<{ prospect: InviteDeliveryStatus; support: InviteDeliveryStatus }> {
  if (!isCalendarConfigured()) return { prospect: 'NOT_CONFIGURED', support: input.standby ? 'NOT_CONFIGURED' : 'NOT_REQUESTED' };
  const ctx = await getSessionContext(input.sessionId);
  const productName = ctx?.product.name ?? 'product';
  const end = new Date(input.scheduledFor.getTime() + input.durationMinutes * 60_000);
  const origin = environment.allowedOrigins[0] ?? 'http://localhost:5173';

  const prospect = await send(input.sessionId, 'prospect', input.prospect.email, {
    summary: `Your ${productName} demo with MetaMate`,
    description: [
      `Hi ${input.prospect.name}, MetaMate (an AI demo guide) will walk you through ${productName} live and answer your questions.`,
      input.standby ? `${input.standby.name} from the team is on standby if you'd like a human.` : null,
      '',
      'Join from your browser (personal link, please do not forward):',
      input.prospectJoinUrl,
      '',
      'No download or sign-in needed.',
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
    start: input.scheduledFor,
    end,
    attendeeEmails: [input.prospect.email],
  });

  const support = input.standby
    ? await send(input.sessionId, 'support', input.standby.email, {
        summary: `Standby: ${productName} demo with ${input.prospect.name}`,
        description: [
          `You're on standby for a MetaMate demo of ${productName} with ${input.prospect.name}${input.prospect.company ? ` (${input.prospect.company})` : ''}.`,
          'If MetaMate needs you, the handoff brief appears on your dashboard and you can join from there:',
          `${origin}/support`,
        ].join('\n'),
        start: input.scheduledFor,
        end,
        attendeeEmails: [input.standby.email],
      })
    : 'NOT_REQUESTED';

  return { prospect, support };
}

async function send(
  sessionId: string,
  audience: 'prospect' | 'support',
  email: string,
  event: Parameters<typeof createCalendarEvent>[0],
): Promise<InviteDeliveryStatus> {
  let status: InviteDeliveryStatus;
  if (isTestAddress(email)) {
    status = 'SKIPPED_TEST_ADDRESS';
  } else {
    try {
      const { eventId } = await createCalendarEvent(event);
      if (audience === 'prospect') await setSessionCalendarEvent(sessionId, eventId);
      status = 'SENT';
    } catch (error) {
      logger.warn('Schedule invite failed', { sessionId, audience, error: error instanceof Error ? error.message.slice(0, 160) : 'unknown' });
      status = 'FAILED';
    }
  }
  // Recorded without the link or the address.
  await recordEvent(sessionId, 'schedule:invite', { audience, status }).catch(() => undefined);
  return status;
}
