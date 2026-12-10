import { google } from 'googleapis';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger } from '../utils/logger.js';

export interface BusyInterval {
  start: string;
  end: string;
}

function getCalendar() {
  const { clientId, clientSecret, refreshToken, redirectUri } = environment.google;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new AppError(503, 'CALENDAR_NOT_CONFIGURED', 'Google Calendar credentials are not configured');
  }
  const auth = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  auth.setCredentials({ refresh_token: refreshToken });
  return google.calendar({ version: 'v3', auth });
}

export function isCalendarConfigured(): boolean {
  const g = environment.google;
  return Boolean(g.clientId && g.clientSecret && g.refreshToken);
}

/** Busy intervals for the given calendar ids (default: the configured demo calendar). */
export async function getBusyIntervals(
  timeMin: Date,
  timeMax: Date,
  calendarIds: string[] = [environment.google.calendarId],
): Promise<Record<string, BusyInterval[]>> {
  try {
    const res = await getCalendar().freebusy.query({
      requestBody: {
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        items: calendarIds.map((id) => ({ id })),
      },
    });
    const out: Record<string, BusyInterval[]> = {};
    for (const id of calendarIds) {
      out[id] = (res.data.calendars?.[id]?.busy ?? []).flatMap((b) =>
        b.start && b.end ? [{ start: b.start, end: b.end }] : [],
      );
    }
    return out;
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error('Calendar free/busy failed', { error: error instanceof Error ? error.message : String(error) });
    throw new AppError(502, 'CALENDAR_ERROR', 'Could not check calendar availability');
  }
}

export interface CreateEventInput {
  summary: string;
  description?: string;
  start: Date;
  end: Date;
  attendeeEmails: string[];
}

/** Creates an event and returns its id. Sends invites to attendees. */
export async function createCalendarEvent(input: CreateEventInput): Promise<{ eventId: string; htmlLink: string | null }> {
  try {
    const res = await getCalendar().events.insert({
      calendarId: environment.google.calendarId,
      sendUpdates: 'all',
      requestBody: {
        summary: input.summary,
        description: input.description,
        start: { dateTime: input.start.toISOString() },
        end: { dateTime: input.end.toISOString() },
        attendees: input.attendeeEmails.map((email) => ({ email })),
      },
    });
    if (!res.data.id) throw new Error('Calendar returned no event id');
    return { eventId: res.data.id, htmlLink: res.data.htmlLink ?? null };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error('Calendar event creation failed', { error: error instanceof Error ? error.message : String(error) });
    throw new AppError(502, 'CALENDAR_ERROR', 'Could not create the calendar event');
  }
}
