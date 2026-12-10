import type { SessionStatus, WebSocketEventType } from '@metamate/shared';
import { recordEvent, updateSessionStatus } from '../storage/sessionEventStore.js';
import { logger } from '../utils/logger.js';

/**
 * Seam to Dev A's WebSocket layer. Default: persist the event only.
 * Dev A calls `setEventEmitter` from websocket/sessionWebSocket.ts to broadcast events to clients.
 */
type Emitter = (sessionId: string, type: WebSocketEventType, payload: Record<string, unknown>) => void;
let emitter: Emitter | null = null;

export function setEventEmitter(fn: Emitter): void {
  emitter = fn;
}

export async function emitSessionEvent(
  sessionId: string,
  type: WebSocketEventType,
  payload: Record<string, unknown> = {},
): Promise<void> {
  emitter?.(sessionId, type, payload);
  await recordEvent(sessionId, type, payload).catch((error: unknown) =>
    logger.warn('Failed to record session event', { type, error: error instanceof Error ? error.message : String(error) }),
  );
}

export async function setStatus(
  sessionId: string,
  status: SessionStatus,
  extra: { failureReason?: string; startedAt?: Date; endedAt?: Date } = {},
): Promise<void> {
  await updateSessionStatus(sessionId, status, extra);
}
