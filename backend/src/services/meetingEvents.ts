import type { SessionWebSocketEvent, WebSocketEventType } from '@metamate/shared';
import { isLiveKitConfigured, sendRoomData } from '../integrations/livekitClient.js';
import { logger } from '../utils/logger.js';

/**
 * Real-time meeting events, delivered to the session's LiveKit room as reliable data messages
 * (topic MEETING_EVENTS_TOPIC). Everyone in the room already holds a token for this session, so the room
 * is the authorization boundary. Only events every participant may see are forwarded:
 *  - browser:ready (carries the provider live-view URL), escalation:notification (invite status) and
 *    analytics:* are never sent;
 *  - session payloads drop assignedTeamMemberId.
 * Events are still persisted to session_events by sessionHooks.publish, so nothing is lost if this fails.
 */
export const MEETING_EVENTS_TOPIC = 'metamate.events';
const MAX_BYTES = 14_000; // LiveKit reliable packets are limited to ~15 KiB

const FORWARDED: ReadonlySet<WebSocketEventType> = new Set<WebSocketEventType>([
  'session:initializing',
  'session:ready',
  'session:started',
  'session:ended',
  'session:error',
  'session:updated',
  'agent:thinking',
  'agent:speaking',
  'agent:idle',
  'agent:audio-failed',
  'browser:navigating',
  'browser:action-completed',
  'browser:error',
  'conversation:message',
  'escalation:requested',
  'escalation:assigned',
  'escalation:accepted',
  'escalation:resolved',
  'escalation:unavailable',
  'human:joined',
  'human:left',
]);

/** Room naming convention from demoSessionService.createDemoSession. */
export const roomNameFor = (sessionId: string): string => `mm-${sessionId}`;

/**
 * The participant-safe copy of an event, or null when it must not leave the backend. Used for both
 * participant channels: the LiveKit room (below) and the session WebSocket (websocket/sessionWebSocket.ts).
 */
export function toParticipantEvent(event: SessionWebSocketEvent): SessionWebSocketEvent | null {
  if (!FORWARDED.has(event.type)) return null;
  let payload: unknown = event.payload;
  if (event.type.startsWith('session:') && payload && typeof payload === 'object' && 'session' in payload) {
    const { session } = payload as { session: Record<string, unknown> };
    payload = { ...(payload as object), session: { ...session, assignedTeamMemberId: null } };
  }
  return { type: event.type, sessionId: event.sessionId, timestamp: event.timestamp, payload } as SessionWebSocketEvent;
}

/** Returns the JSON to send to the room, or null when the event must not leave the backend (or is too big). */
export function toMeetingEventPayload(event: SessionWebSocketEvent): string | null {
  const safe = toParticipantEvent(event);
  if (!safe) return null;
  const json = JSON.stringify(safe);
  return Buffer.byteLength(json) <= MAX_BYTES ? json : null;
}

const encoder = new TextEncoder();

/** sessionHooks emitter: fire-and-forget, never throws into the publisher. */
export function forwardMeetingEvent(event: SessionWebSocketEvent): void {
  if (!isLiveKitConfigured()) return;
  const json = toMeetingEventPayload(event);
  if (!json) return;
  sendRoomData(roomNameFor(event.sessionId), encoder.encode(json), MEETING_EVENTS_TOPIC).catch((error: unknown) => {
    // Expected before anyone joins or after the room closes; not an error for the demo.
    logger.debug('Meeting event not delivered', { type: event.type, error: error instanceof Error ? error.message.slice(0, 120) : 'unknown' });
  });
}
