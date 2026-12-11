import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { z } from 'zod';
import {
  isTerminalSessionStatus,
  SESSION_WS_PATH,
  WS_CLOSE_CODES,
  type ParticipantRole,
  type SessionWebSocketEvent,
  type WebSocketControlMessage,
} from '@metamate/shared';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { authorizeSessionParticipant } from '../services/demoSessionService.js';
import { onSessionEvent } from '../services/sessionEventBus.js';
import { toParticipantEvent } from '../services/meetingEvents.js';
import { logger } from '../utils/logger.js';

/**
 * Session WebSocket (Dev A). One socket subscribes to exactly one demo session.
 *
 * Protocol (shared/src/constants/websocketEvents.ts):
 *   1. Connect to ws(s)://<backend>/ws from an allowed origin.
 *   2. Within SUBSCRIBE_TIMEOUT_MS send {type:'subscribe', sessionId, joinKey}. The join key is verified
 *      exactly like the HTTP join (signature, expiry, session, subject). Failure closes with 4401.
 *   3. Server replies {type:'subscribed'} and then forwards every SessionWebSocketEvent of that session.
 *   4. Client may send {type:'ping'} (answered with {type:'pong'}); the server also sends ping frames
 *      and drops sockets that stop answering.
 *   5. When the session ends the server sends the final event, then closes with 4410.
 * The join key is never logged and never echoed back.
 */

const SUBSCRIBE_TIMEOUT_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 30_000;
/** Inbound frames are tiny control messages; anything bigger is rejected by ws itself. */
const MAX_INBOUND_BYTES = 4 * 1024;
/** A client this far behind is not reading: drop it rather than buffer without limit. */
const MAX_BUFFERED_BYTES = 2 * 1024 * 1024;
/** Lets the final session:ended event flush before the socket is closed. */
const END_CLOSE_DELAY_MS = 3_000;

const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('subscribe'), sessionId: z.uuid(), joinKey: z.string().min(1).max(2048) }),
  z.object({ type: z.literal('ping') }),
]);

interface Subscriber {
  socket: WebSocket;
  sessionId: string | null;
  role: ParticipantRole | null;
  alive: boolean;
  authorizing: boolean;
}

export interface SessionWebSocketServer {
  /** Number of subscribed sockets (all sessions). */
  subscriberCount(): number;
  /** Closes every socket (1001 going away) and stops the server. Safe to call twice. */
  close(): Promise<void>;
}

const subscribersBySession = new Map<string, Set<Subscriber>>();

function send(subscriber: Subscriber, message: WebSocketControlMessage | SessionWebSocketEvent | string): void {
  const { socket } = subscriber;
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    logger.warn('WebSocket client too slow; disconnecting', { sessionId: subscriber.sessionId });
    socket.terminate();
    return;
  }
  socket.send(typeof message === 'string' ? message : JSON.stringify(message));
}

function removeSubscriber(subscriber: Subscriber): void {
  if (!subscriber.sessionId) return;
  const set = subscribersBySession.get(subscriber.sessionId);
  set?.delete(subscriber);
  if (set && set.size === 0) subscribersBySession.delete(subscriber.sessionId);
}

function isSessionEnding(event: SessionWebSocketEvent): boolean {
  if (event.type === 'session:ended') return true;
  return event.type === 'session:updated' && isTerminalSessionStatus(event.payload.session.status);
}

/** Sends one event to every socket subscribed to its session. Serialised once. */
function broadcast(event: SessionWebSocketEvent): void {
  const set = subscribersBySession.get(event.sessionId);
  if (!set || set.size === 0) return;
  // Same allowlist as the LiveKit room: never browser:ready (live-view URL), notifications or analytics.
  const safe = toParticipantEvent(event);
  if (safe) {
    const data = JSON.stringify(safe);
    for (const subscriber of set) send(subscriber, data);
  }

  if (isSessionEnding(event)) {
    // No more events will come: close after the final one is flushed so clients stop reconnecting.
    const sockets = [...set];
    setTimeout(() => {
      for (const subscriber of sockets) {
        if (subscriber.socket.readyState === WebSocket.OPEN) subscriber.socket.close(WS_CLOSE_CODES.SESSION_ENDED, 'Session ended');
      }
    }, END_CLOSE_DELAY_MS).unref();
  }
}

/** Browsers always send Origin. Non-browser clients (scripts, tests) are allowed only outside production. */
function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return !environment.isProduction;
  return environment.allowedOrigins.includes(origin);
}

function rejectUpgrade(socket: Duplex, status: number, reason: string): void {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

async function handleSubscribe(subscriber: Subscriber, sessionId: string, joinKey: string): Promise<void> {
  if (subscriber.sessionId || subscriber.authorizing) {
    subscriber.socket.close(WS_CLOSE_CODES.BAD_REQUEST, 'Already subscribed');
    return;
  }
  subscriber.authorizing = true;
  try {
    const { grant, session } = await authorizeSessionParticipant(sessionId, joinKey, ['PROSPECT', 'HUMAN']);
    if (subscriber.socket.readyState !== WebSocket.OPEN) return;
    if (isTerminalSessionStatus(session.status)) {
      subscriber.socket.close(WS_CLOSE_CODES.SESSION_ENDED, 'Session ended');
      return;
    }
    subscriber.sessionId = sessionId;
    subscriber.role = grant.role;
    let set = subscribersBySession.get(sessionId);
    if (!set) {
      set = new Set();
      subscribersBySession.set(sessionId, set);
    }
    set.add(subscriber);
    send(subscriber, { type: 'subscribed', sessionId, role: grant.role });
    logger.info('WebSocket subscribed', { sessionId, role: grant.role });
  } catch (error) {
    const isAuthError = error instanceof AppError && (error.statusCode === 401 || error.statusCode === 403 || error.statusCode === 404);
    if (!isAuthError) {
      logger.warn('WebSocket subscribe failed', { sessionId, error: error instanceof Error ? error.message : String(error) });
    }
    // 404 (unknown session) is reported as unauthorised too: nothing to learn by probing ids.
    subscriber.socket.close(isAuthError ? WS_CLOSE_CODES.UNAUTHORIZED : 1011, isAuthError ? 'Unauthorized' : 'Server error');
  } finally {
    subscriber.authorizing = false;
  }
}

function handleConnection(socket: WebSocket): void {
  const subscriber: Subscriber = { socket, sessionId: null, role: null, alive: true, authorizing: false };

  const subscribeTimer = setTimeout(() => {
    if (!subscriber.sessionId) socket.close(WS_CLOSE_CODES.BAD_REQUEST, 'Subscribe timeout');
  }, SUBSCRIBE_TIMEOUT_MS);
  subscribeTimer.unref();

  socket.on('pong', () => {
    subscriber.alive = true;
  });

  socket.on('message', (raw: RawData, isBinary: boolean) => {
    subscriber.alive = true;
    if (isBinary) {
      socket.close(WS_CLOSE_CODES.BAD_REQUEST, 'Text frames only');
      return;
    }
    let parsed: z.infer<typeof clientMessageSchema>;
    try {
      parsed = clientMessageSchema.parse(JSON.parse(raw.toString()));
    } catch {
      // Never echo or log the frame: it may contain a join key.
      socket.close(WS_CLOSE_CODES.BAD_REQUEST, 'Malformed message');
      return;
    }
    if (parsed.type === 'ping') {
      send(subscriber, { type: 'pong' });
      return;
    }
    clearTimeout(subscribeTimer);
    void handleSubscribe(subscriber, parsed.sessionId, parsed.joinKey);
  });

  socket.on('close', () => {
    clearTimeout(subscribeTimer);
    removeSubscriber(subscriber);
  });

  socket.on('error', (error) => {
    logger.warn('WebSocket error', { sessionId: subscriber.sessionId, error: error.message });
  });

  heartbeatTargets.add(subscriber);
  socket.once('close', () => heartbeatTargets.delete(subscriber));
}

const heartbeatTargets = new Set<Subscriber>();
let attached: SessionWebSocketServer | null = null;

/**
 * Attaches the session WebSocket to the backend's HTTP server (same port, path SESSION_WS_PATH)
 * and starts forwarding session events. Call once, from server.ts.
 */
export function attachSessionWebSocket(server: Server): SessionWebSocketServer {
  if (attached) return attached;

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_INBOUND_BYTES, perMessageDeflate: false });
  wss.on('connection', handleConnection);

  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (request.url ?? '').split('?')[0];
    if (path !== SESSION_WS_PATH) {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }
    if (!isOriginAllowed(request.headers.origin)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  };
  server.on('upgrade', onUpgrade);

  // Ping every socket; terminate the ones that did not answer the previous ping (dead peers).
  const heartbeat = setInterval(() => {
    for (const subscriber of heartbeatTargets) {
      if (!subscriber.alive) {
        subscriber.socket.terminate();
        continue;
      }
      subscriber.alive = false;
      if (subscriber.socket.readyState === WebSocket.OPEN) subscriber.socket.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  const unsubscribe = onSessionEvent(broadcast);
  logger.info('Session WebSocket ready', { path: SESSION_WS_PATH });

  let closing: Promise<void> | null = null;
  attached = {
    subscriberCount: () => [...subscribersBySession.values()].reduce((sum, set) => sum + set.size, 0),
    close: () => {
      closing ??= new Promise<void>((resolve) => {
        clearInterval(heartbeat);
        unsubscribe();
        server.off('upgrade', onUpgrade);
        for (const client of wss.clients) client.close(1001, 'Server shutting down');
        subscribersBySession.clear();
        heartbeatTargets.clear();
        // Give clients a moment to receive the close frame, then drop whatever is left.
        const force = setTimeout(() => {
          for (const client of wss.clients) client.terminate();
        }, 1_000);
        force.unref();
        wss.close(() => {
          clearTimeout(force);
          resolve();
        });
      });
      return closing;
    },
  };
  return attached;
}
