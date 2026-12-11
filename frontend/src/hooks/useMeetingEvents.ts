import { useCallback, useEffect, useRef, useState } from 'react'
import { useConnectionState, useRoomContext } from '@livekit/components-react'
import { ConnectionState, RoomEvent } from 'livekit-client'
import type { AgentStatus, ConversationMessage, Escalation, SessionStatus, TeamMemberSummary } from '@metamate/shared'
import { getTranscript, listEscalations } from '@/services/demoSessionApi'

/**
 * Live meeting state from REAL backend events only:
 *  - LiveKit data messages (topic "metamate.events") published by the backend for this room;
 *  - a transcript backfill on (re)connect, so a refresh or reconnect loses nothing;
 *  - escalation polling while a handoff is in flight, as a safety net for a missed data message.
 * Nothing here is timed or simulated.
 */
export const MEETING_EVENTS_TOPIC = 'metamate.events'
const ESCALATION_POLL_MS = 3000

export interface ActiveEscalation {
  escalation: Escalation
  assignee: TeamMemberSummary | null
}

export interface MeetingEventsState {
  messages: ConversationMessage[]
  agentStatus: AgentStatus
  escalation: ActiveEscalation | null
  /** Teammate in the room according to the backend (human:joined / human:left). */
  humanFromEvents: TeamMemberSummary | null
  browser: { url: string | null; description: string | null }
  sessionStatus: SessionStatus | null
  /** Set after escalation:resolved until MetaMate next speaks or goes idle. */
  resuming: boolean
  handedBackBy: TeamMemberSummary | null
  audioFailed: string | null
  mergeTranscript: (messages: ConversationMessage[]) => void
}

interface EventEnvelope {
  type: string
  payload: Record<string, unknown>
}

const ACTIVE: ReadonlyArray<Escalation['status']> = ['REQUESTED', 'ASSIGNED', 'ACCEPTED']

export function useMeetingEvents(sessionId: string, joinKey: string, initialStatus: SessionStatus): MeetingEventsState {
  const room = useRoomContext()
  const connection = useConnectionState()
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const [agentStatus, setAgentStatus] = useState<AgentStatus>('IDLE')
  const [escalation, setEscalation] = useState<ActiveEscalation | null>(null)
  const [humanFromEvents, setHuman] = useState<TeamMemberSummary | null>(null)
  const [browser, setBrowser] = useState<{ url: string | null; description: string | null }>({ url: null, description: null })
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | null>(initialStatus)
  const [resuming, setResuming] = useState(false)
  const [audioFailed, setAudioFailed] = useState<string | null>(null)
  const assigneeRef = useRef<TeamMemberSummary | null>(null)
  /** The teammate of the hand-off that was just resolved (for the "handed back" state). */
  const [handedBackBy, setHandedBackBy] = useState<TeamMemberSummary | null>(null)

  const mergeMessages = useCallback((incoming: ConversationMessage[]) => {
    setMessages((current) => {
      const byId = new Map(current.map((m) => [m.id, m]))
      for (const message of incoming) byId.set(message.id, message)
      return [...byId.values()].sort((a, b) => a.sequence - b.sequence)
    })
  }, [])

  const applyEscalation = useCallback((next: Escalation, assignee?: TeamMemberSummary | null) => {
    if (assignee !== undefined) assigneeRef.current = assignee
    if (next.status === 'RESOLVED') {
      setHandedBackBy(assigneeRef.current)
      setEscalation(null)
      setResuming(true)
      return
    }
    setEscalation({ escalation: next, assignee: assignee ?? assigneeRef.current })
  }, [])

  // Data messages from the backend.
  useEffect(() => {
    const decoder = new TextDecoder()
    const onData = (payload: Uint8Array, _participant: unknown, _kind: unknown, topic?: string) => {
      if (topic !== MEETING_EVENTS_TOPIC) return
      let event: EventEnvelope
      try {
        event = JSON.parse(decoder.decode(payload)) as EventEnvelope
      } catch {
        return
      }
      const p = event.payload
      switch (event.type) {
        case 'conversation:message':
          mergeMessages([p as unknown as ConversationMessage])
          break
        case 'agent:thinking':
        case 'agent:speaking':
        case 'agent:idle': {
          const status = (p.status as AgentStatus | undefined) ?? 'IDLE'
          setAgentStatus(status)
          if (status === 'SPEAKING' || status === 'IDLE') setResuming(false)
          break
        }
        case 'agent:audio-failed':
          setAudioFailed(typeof p.message === 'string' ? p.message : 'MetaMate’s voice is unavailable right now; replies appear as text.')
          break
        case 'escalation:requested':
        case 'escalation:accepted':
          applyEscalation(p.escalation as Escalation)
          break
        case 'escalation:assigned':
          applyEscalation(p.escalation as Escalation, (p.assignee as TeamMemberSummary | undefined) ?? null)
          break
        case 'escalation:unavailable':
          applyEscalation(p.escalation as Escalation)
          break
        case 'escalation:resolved':
          applyEscalation(p.escalation as Escalation)
          setHuman(null)
          break
        case 'human:joined':
          setHuman((p.teamMember as TeamMemberSummary | null) ?? null)
          break
        case 'human:left':
          setHuman(null)
          break
        case 'browser:navigating':
          setBrowser({ url: typeof p.url === 'string' ? p.url : null, description: typeof p.description === 'string' ? p.description : null })
          break
        case 'browser:action-completed': {
          const state = p.state as { currentUrl?: string | null } | undefined
          setBrowser((b) => ({ url: state?.currentUrl ?? b.url, description: typeof p.description === 'string' ? p.description : b.description }))
          break
        }
        default:
          if (event.type.startsWith('session:')) {
            const session = p.session as { status?: SessionStatus } | undefined
            if (session?.status) setSessionStatus(session.status)
          }
      }
    }
    room.on(RoomEvent.DataReceived, onData)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
    }
  }, [room, mergeMessages, applyEscalation])

  // Backfill on connect and after every reconnect.
  useEffect(() => {
    if (connection !== ConnectionState.Connected) return
    const controller = new AbortController()
    getTranscript(sessionId, joinKey, controller.signal)
      .then(mergeMessages)
      .catch(() => undefined)
    listEscalations(sessionId, joinKey, controller.signal)
      .then((all) => {
        // Newest first: only the latest hand-off matters (an old UNAVAILABLE one is history).
        const newest = all[0]
        const live = newest && (ACTIVE.includes(newest.escalation.status) || newest.escalation.status === 'UNAVAILABLE') ? newest : undefined
        if (live) applyEscalation(live.escalation, live.assignee)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [connection, sessionId, joinKey, mergeMessages, applyEscalation])

  // Safety net while a handoff is in flight (catches UNAVAILABLE and any missed message).
  const inFlight = escalation !== null && ACTIVE.includes(escalation.escalation.status)
  useEffect(() => {
    if (!inFlight) return
    const timer = window.setInterval(() => {
      listEscalations(sessionId, joinKey)
        .then((all) => {
          const current = all.find((e) => e.escalation.id === escalation?.escalation.id)
          if (current && current.escalation.status !== escalation?.escalation.status) applyEscalation(current.escalation, current.assignee)
        })
        .catch(() => undefined)
    }, ESCALATION_POLL_MS)
    return () => window.clearInterval(timer)
  }, [inFlight, sessionId, joinKey, escalation, applyEscalation])

  return {
    messages,
    agentStatus,
    escalation,
    humanFromEvents,
    browser,
    sessionStatus,
    resuming,
    handedBackBy,
    audioFailed,
    mergeTranscript: mergeMessages,
  }
}
