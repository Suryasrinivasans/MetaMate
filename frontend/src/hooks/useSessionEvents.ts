import { useEffect, useRef, useState } from 'react'
import type { ParticipantRole, SessionWebSocketEvent } from '@metamate/shared'
import { connectSessionSocket, type SocketStatus } from '@/services/websocketClient'

interface UseSessionEventsOptions {
  sessionId: string
  /** The participant's join key. No connection is made without one. */
  joinKey: string | null
  /** False once the meeting is over (or not yet loaded): no connection. */
  enabled: boolean
  onEvent: (event: SessionWebSocketEvent) => void
  /** Initial subscription and every reconnection: re-fetch authoritative state here. */
  onSubscribed: (role: ParticipantRole) => void
}

/**
 * Keeps exactly one session WebSocket open while `enabled`. Callbacks are read through refs, so
 * re-renders never reconnect. The connect is deferred by a tick so React StrictMode's
 * mount-unmount-mount opens a single socket instead of two.
 */
export function useSessionEvents({ sessionId, joinKey, enabled, onEvent, onSubscribed }: UseSessionEventsOptions): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>('closed')
  const onEventRef = useRef(onEvent)
  const onSubscribedRef = useRef(onSubscribed)
  useEffect(() => {
    onEventRef.current = onEvent
    onSubscribedRef.current = onSubscribed
  })

  useEffect(() => {
    if (!enabled || !joinKey || !sessionId) return
    let socket: ReturnType<typeof connectSessionSocket> | null = null
    const timer = setTimeout(() => {
      socket = connectSessionSocket({
        sessionId,
        joinKey,
        onEvent: (event) => onEventRef.current(event),
        onSubscribed: (role) => onSubscribedRef.current(role),
        onStatus: setStatus,
      })
    }, 0)
    return () => {
      clearTimeout(timer)
      socket?.close()
    }
  }, [sessionId, joinKey, enabled])

  return enabled && joinKey ? status : 'closed'
}
