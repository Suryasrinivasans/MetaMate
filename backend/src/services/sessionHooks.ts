import type {
  AgentStatus,
  SessionStatus,
  SessionWebSocketEvent,
  WebSocketEventPayloads,
  WebSocketEventType,
} from '@metamate/shared';
import { getSessionContext } from '../storage/conversationStore.js';
import { recordEvent, updateSessionStatus } from '../storage/sessionEventStore.js';
import { logger } from '../utils/logger.js';
import { toDemoSession } from './dtoMappers.js';

/**
 * Seams to Dev A's infrastructure.
 *  - Events: Dev A's WebSocket layer calls `setEventEmitter` to broadcast every event. Events are
 *    always persisted to session_events (they are also the analytics trail).
 *  - Status: Dev A's demoSessionService may call `setStatusHandler` to own lifecycle transitions;
 *    the default writes the status directly so Dev B can be tested alone.
 */
type Emitter = (event: SessionWebSocketEvent) => void;
export type StatusExtra = { failureReason?: string; startedAt?: Date; endedAt?: Date };
type StatusHandler = (sessionId: string, status: SessionStatus, extra: StatusExtra) => Promise<void>;

let emitter: Emitter | null = null;
let statusHandler: StatusHandler = updateSessionStatus;

export function setEventEmitter(fn: Emitter | null): void {
  emitter = fn;
}

export function setStatusHandler(fn: StatusHandler | null): void {
  statusHandler = fn ?? updateSessionStatus;
}

/** Typed publish: the payload must match the shared contract for that event type. */
export async function publish<T extends WebSocketEventType>(
  sessionId: string,
  type: T,
  payload: WebSocketEventPayloads[T],
): Promise<void> {
  const event = { type, sessionId, timestamp: new Date().toISOString(), payload } as SessionWebSocketEvent;
  try {
    emitter?.(event);
  } catch (error) {
    logger.warn('Event emitter threw', { type, error: error instanceof Error ? error.message : String(error) });
  }
  await recordEvent(sessionId, type, payload as unknown as Record<string, unknown>).catch((error: unknown) =>
    logger.warn('Failed to record session event', { type, error: error instanceof Error ? error.message : String(error) }),
  );
}

export const emitAgentStatus = (sessionId: string, status: AgentStatus): Promise<void> =>
  publish(sessionId, status === 'THINKING' ? 'agent:thinking' : status === 'SPEAKING' ? 'agent:speaking' : 'agent:idle', { status });

/** session:* lifecycle events carry the session after the change. */
export async function emitLifecycle(
  sessionId: string,
  type: 'session:initializing' | 'session:ready' | 'session:started' | 'session:ended',
): Promise<void> {
  const ctx = await getSessionContext(sessionId);
  if (ctx) await publish(sessionId, type, { session: toDemoSession(ctx.session) });
}

export const emitSessionError = (sessionId: string, code: string, message: string): Promise<void> =>
  publish(sessionId, 'session:error', { code, message });

export async function setStatus(sessionId: string, status: SessionStatus, extra: StatusExtra = {}): Promise<void> {
  await statusHandler(sessionId, status, extra);
}
