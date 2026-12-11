import { isTerminalSessionStatus, type SessionWebSocketEvent } from '@metamate/shared';
import { logger } from '../utils/logger.js';
import { closeEscalationsForEndedSession } from './escalationService.js';
import { onSessionEvent } from './sessionEventBus.js';

/**
 * When a session ends (however it ends: the prospect, the orchestrator, a failure, an admin script in
 * this process), any hand-off still in progress is closed and its in-memory handoff state dropped, so
 * no expert is left "invited" to a call that is over. Presence, join timeouts and handback timers are
 * owned by the handoff coordinator (handoffCoordinator.ts), not here.
 */

function handleEvent(event: SessionWebSocketEvent): void {
  if (event.type !== 'session:ended' && event.type !== 'session:updated') return;
  if (!isTerminalSessionStatus(event.payload.session.status)) return;
  void closeEscalationsForEndedSession(event.sessionId).catch((error: unknown) =>
    logger.warn('Could not close hand-offs of an ended session', {
      sessionId: event.sessionId,
      error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    }),
  );
}

let stopFn: (() => void) | null = null;

/** Call once at startup; returns a stop function. */
export function startEscalationCleanup(): () => void {
  if (stopFn) return stopFn;
  const unsubscribe = onSessionEvent(handleEvent);
  stopFn = () => {
    unsubscribe();
    stopFn = null;
  };
  return stopFn;
}
