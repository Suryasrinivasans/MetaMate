import {
  SESSION_WS_PATH,
  WS_CLOSE_CODES,
  WS_EVENTS,
  type ParticipantRole,
  type SessionWebSocketEvent,
  type WebSocketClientMessage,
} from '@metamate/shared'

/**
 * The one WebSocket connection of a meeting page (backend: backend/src/websocket/sessionWebSocket.ts).
 * Subscribes to a single session with the participant's join key, sent in the first message (never in
 * the URL). Reconnects with capped exponential backoff and jitter; stops for good on an auth failure
 * (4401), a malformed-request close (4400), the end of the session (4410), or close().
 * Never logs the join key or message contents.
 */

export type SocketStatus =
  /** First connection attempt in progress. */
  | 'connecting'
  /** Subscribed: events are flowing. */
  | 'open'
  /** Lost the connection; retrying with backoff. */
  | 'reconnecting'
  /** The join key was rejected (expired or invalid). No retries. */
  | 'unauthorized'
  /** The session ended; the server will send nothing more. */
  | 'ended'
  /** Closed on purpose (page left) or after a protocol error. */
  | 'closed'

export interface SessionSocketOptions {
  sessionId: string
  joinKey: string
  onEvent: (event: SessionWebSocketEvent) => void
  /** Called on every successful (re)subscription: the moment to re-fetch authoritative state. */
  onSubscribed: (role: ParticipantRole) => void
  onStatus: (status: SocketStatus) => void
}

export interface SessionSocket {
  close: () => void
}

const INITIAL_RETRY_MS = 1_000
const MAX_RETRY_MS = 30_000
const HEARTBEAT_MS = 25_000
const PONG_TIMEOUT_MS = 10_000

const EVENT_TYPES = new Set<string>(Object.values(WS_EVENTS))

/** ws(s)://host/ws, from VITE_WS_URL or derived from the API URL. Upgraded to wss on https pages. */
export function sessionSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:4000/api'
  const url = new URL(configured || apiBase, window.location.href)
  if (url.protocol === 'http:') url.protocol = 'ws:'
  if (url.protocol === 'https:') url.protocol = 'wss:'
  // A secure page cannot open an insecure socket (mixed content).
  if (window.location.protocol === 'https:' && url.protocol === 'ws:') url.protocol = 'wss:'
  // VITE_WS_URL is usually just the origin; the API URL ends in /api. Either way the socket lives at /ws.
  if (!configured || url.pathname === '/' || url.pathname === '') url.pathname = SESSION_WS_PATH
  url.search = ''
  url.hash = ''
  return url.toString()
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

type Incoming =
  | { kind: 'subscribed'; role: ParticipantRole }
  | { kind: 'pong' }
  | { kind: 'event'; event: SessionWebSocketEvent }
  | null

/** Validates the envelope. Anything unexpected (unknown type, other session, bad shape) is dropped. */
function parse(data: unknown, sessionId: string): Incoming {
  if (typeof data !== 'string') return null
  let message: unknown
  try {
    message = JSON.parse(data)
  } catch {
    return null
  }
  if (!isObject(message) || typeof message.type !== 'string') return null
  if (message.type === 'pong') return { kind: 'pong' }
  if (message.type === 'subscribed') {
    const role = message.role
    if (message.sessionId !== sessionId || (role !== 'PROSPECT' && role !== 'HUMAN' && role !== 'AGENT')) return null
    return { kind: 'subscribed', role }
  }
  if (!EVENT_TYPES.has(message.type)) return null
  if (message.sessionId !== sessionId || typeof message.timestamp !== 'string' || !isObject(message.payload)) return null
  return { kind: 'event', event: message as unknown as SessionWebSocketEvent }
}

export function connectSessionSocket(options: SessionSocketOptions): SessionSocket {
  const url = sessionSocketUrl()
  let socket: WebSocket | null = null
  let stopped = false
  let everSubscribed = false
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let pongTimer: ReturnType<typeof setTimeout> | null = null

  const send = (message: WebSocketClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }

  const stopHeartbeat = () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer)
    if (pongTimer) clearTimeout(pongTimer)
    heartbeatTimer = null
    pongTimer = null
  }

  const startHeartbeat = () => {
    stopHeartbeat()
    heartbeatTimer = setInterval(() => {
      send({ type: 'ping' })
      if (pongTimer) return
      // No pong in time: the connection is dead even if the browser hasn't noticed. Close to reconnect.
      pongTimer = setTimeout(() => socket?.close(), PONG_TIMEOUT_MS)
    }, HEARTBEAT_MS)
  }

  const finish = (status: SocketStatus) => {
    stopped = true
    stopHeartbeat()
    if (retryTimer) clearTimeout(retryTimer)
    window.removeEventListener('online', reconnectNow)
    options.onStatus(status)
  }

  const scheduleReconnect = () => {
    const base = Math.min(MAX_RETRY_MS, INITIAL_RETRY_MS * 2 ** attempt)
    const delay = base / 2 + Math.random() * (base / 2)
    attempt += 1
    options.onStatus('reconnecting')
    retryTimer = setTimeout(open, delay)
  }

  function reconnectNow() {
    // Back online: skip the rest of the backoff wait.
    if (stopped || !retryTimer) return
    clearTimeout(retryTimer)
    retryTimer = null
    open()
  }

  function open() {
    retryTimer = null
    if (stopped) return
    options.onStatus(everSubscribed || attempt > 0 ? 'reconnecting' : 'connecting')
    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch {
      scheduleReconnect()
      return
    }
    socket = ws

    ws.onopen = () => {
      send({ type: 'subscribe', sessionId: options.sessionId, joinKey: options.joinKey })
    }
    ws.onmessage = (message) => {
      const incoming = parse(message.data, options.sessionId)
      if (!incoming) return
      if (incoming.kind === 'pong') {
        if (pongTimer) clearTimeout(pongTimer)
        pongTimer = null
        return
      }
      if (incoming.kind === 'subscribed') {
        attempt = 0
        everSubscribed = true
        startHeartbeat()
        options.onStatus('open')
        options.onSubscribed(incoming.role)
        return
      }
      try {
        options.onEvent(incoming.event)
      } catch {
        // A UI handler bug must not kill the connection.
      }
    }
    ws.onclose = (event) => {
      if (socket === ws) socket = null
      stopHeartbeat()
      if (stopped) return
      if (event.code === WS_CLOSE_CODES.UNAUTHORIZED) return finish('unauthorized')
      if (event.code === WS_CLOSE_CODES.SESSION_ENDED) return finish('ended')
      if (event.code === WS_CLOSE_CODES.BAD_REQUEST) return finish('closed')
      scheduleReconnect()
    }
    // onerror is always followed by onclose; nothing to do here.
  }

  window.addEventListener('online', reconnectNow)
  open()

  return {
    close: () => {
      if (stopped) return
      finish('closed')
      const ws = socket
      socket = null
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close(1000, 'Left the meeting')
    },
  }
}
