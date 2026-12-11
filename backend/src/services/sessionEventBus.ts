import type { SessionWebSocketEvent } from '@metamate/shared';
import { logger } from '../utils/logger.js';
import { setEventEmitter } from './sessionHooks.js';

/**
 * In-process fan-out for session events (Dev A). Every event published through
 * sessionHooks.publish (by any service) reaches each listener here: the WebSocket server
 * broadcasts it, the human-presence service reacts to escalation changes.
 * Listeners run synchronously and must not throw; one failing listener never blocks the others.
 */
type Listener = (event: SessionWebSocketEvent) => void;

const listeners = new Set<Listener>();
let installed = false;

function dispatch(event: SessionWebSocketEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (error) {
      logger.warn('Session event listener failed', { type: event.type, error: error instanceof Error ? error.message : String(error) });
    }
  }
}

/** Subscribes to every session event. Returns an unsubscribe function. */
export function onSessionEvent(listener: Listener): () => void {
  if (!installed) {
    setEventEmitter(dispatch);
    installed = true;
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
