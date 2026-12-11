import { useCallback, useEffect, useMemo, useReducer } from 'react'
import {
  isActiveEscalationStatus,
  type AgentStatus,
  type ConversationMessage,
  type DemoSession,
  type Escalation,
  type EscalationStatus,
  type SessionEscalation,
  type SessionWebSocketEvent,
  type TeamMemberSummary,
} from '@metamate/shared'

/**
 * The meeting page's single source of truth for backend state: session, escalations, agent status.
 * Fed by REST snapshots (initial load, every WebSocket (re)subscription, fallback polling) and by live
 * WebSocket events. Merges are monotonic, so a stale REST response or a late/duplicate event can never
 * move state backwards:
 *  - session: the copy with the newer `updatedAt` wins;
 *  - escalation: status only moves forward (REQUESTED < ASSIGNED < UNAVAILABLE < ACCEPTED < RESOLVED;
 *    UNAVAILABLE -> ACCEPTED is an expert joining after the timeout, RESOLVED is final).
 * Media participation (who is actually in the call) is NOT here: it comes from LiveKit.
 */

const RESUMING_BANNER_MS = 8_000

const STATUS_RANK: Record<EscalationStatus, number> = { REQUESTED: 0, ASSIGNED: 1, UNAVAILABLE: 2, ACCEPTED: 3, RESOLVED: 4 }

export interface MeetingState {
  session: DemoSession | null
  escalations: Record<string, SessionEscalation>
  agentStatus: AgentStatus | null
  /** Escalation that was just resolved live: show "MetaMate is resuming" briefly. */
  resumingId: string | null
  /** Transcript lines by id (REST history + conversation:message events; duplicates collapse). */
  messages: Record<string, ConversationMessage>
}

type Action =
  | { type: 'session'; session: DemoSession }
  | { type: 'escalations'; items: SessionEscalation[] }
  | { type: 'escalation'; escalation: Escalation; assignee: TeamMemberSummary | null | undefined; live: boolean }
  | { type: 'agent'; status: AgentStatus }
  | { type: 'resumingDone'; id: string }
  | { type: 'messages'; items: ConversationMessage[] }

function mergeSession(current: DemoSession | null, next: DemoSession): DemoSession {
  if (!current) return next
  if (current.id !== next.id) return current
  return Date.parse(next.updatedAt) >= Date.parse(current.updatedAt) ? next : current
}

function mergeEscalation(
  current: SessionEscalation | undefined,
  escalation: Escalation,
  assignee: TeamMemberSummary | null | undefined,
): SessionEscalation {
  const knownAssignee = assignee ?? current?.assignee ?? null
  if (!current) return { escalation, assignee: knownAssignee }
  const newer = STATUS_RANK[escalation.status] > STATUS_RANK[current.escalation.status]
  const sameButFresher = escalation.status === current.escalation.status
  return { escalation: newer || sameButFresher ? escalation : current.escalation, assignee: knownAssignee }
}

function reducer(state: MeetingState, action: Action): MeetingState {
  switch (action.type) {
    case 'session':
      return { ...state, session: mergeSession(state.session, action.session) }
    case 'escalations': {
      const escalations = { ...state.escalations }
      for (const item of action.items) escalations[item.escalation.id] = mergeEscalation(escalations[item.escalation.id], item.escalation, item.assignee)
      return { ...state, escalations }
    }
    case 'escalation': {
      const previous = state.escalations[action.escalation.id]
      const merged = mergeEscalation(previous, action.escalation, action.assignee)
      const justResolved =
        action.live && merged.escalation.status === 'RESOLVED' && (!previous || isActiveEscalationStatus(previous.escalation.status))
      return {
        ...state,
        escalations: { ...state.escalations, [action.escalation.id]: merged },
        resumingId: justResolved ? action.escalation.id : state.resumingId,
      }
    }
    case 'agent':
      return { ...state, agentStatus: action.status }
    case 'resumingDone':
      return state.resumingId === action.id ? { ...state, resumingId: null } : state
    case 'messages': {
      const fresh = action.items.filter((m) => m.id && !state.messages[m.id])
      if (fresh.length === 0) return state
      const messages = { ...state.messages }
      for (const m of fresh) messages[m.id] = m
      return { ...state, messages }
    }
  }
}

export interface MeetingStateApi {
  state: MeetingState
  /** The newest escalation of the session (the one the banner is about), or null. */
  current: SessionEscalation | null
  /** True when an escalation is in progress (blocks another "Talk to a human"). */
  hasActiveEscalation: boolean
  applySession: (session: DemoSession) => void
  applyEscalations: (items: SessionEscalation[]) => void
  /** `live` = this is a fresh change (WebSocket event or our own action's response). */
  applyEscalation: (item: SessionEscalation, live: boolean) => void
  /** Transcript lines (history or live); already-known ids are ignored. */
  applyMessages: (items: ConversationMessage[]) => void
  /** Transcript in conversation order (by sequence). */
  messages: ConversationMessage[]
  /**
   * Applies one WebSocket event. Returns true when state needs a REST re-sync (e.g. an escalation
   * names an assignee we have no public summary for).
   */
  applyEvent: (event: SessionWebSocketEvent) => boolean
}

export function useMeetingState(): MeetingStateApi {
  const [state, dispatch] = useReducer(reducer, { session: null, escalations: {}, agentStatus: null, resumingId: null, messages: {} })

  useEffect(() => {
    if (!state.resumingId) return
    const id = state.resumingId
    const timer = setTimeout(() => dispatch({ type: 'resumingDone', id }), RESUMING_BANNER_MS)
    return () => clearTimeout(timer)
  }, [state.resumingId])

  const applySession = useCallback((session: DemoSession) => dispatch({ type: 'session', session }), [])
  const applyEscalations = useCallback((items: SessionEscalation[]) => dispatch({ type: 'escalations', items }), [])
  const applyEscalation = useCallback(
    (item: SessionEscalation, live: boolean) => dispatch({ type: 'escalation', escalation: item.escalation, assignee: item.assignee, live }),
    [],
  )

  const applyMessages = useCallback((items: ConversationMessage[]) => dispatch({ type: 'messages', items }), [])

  const escalations = state.escalations
  const applyEvent = useCallback(
    (event: SessionWebSocketEvent): boolean => {
      switch (event.type) {
        case 'session:initializing':
        case 'session:ready':
        case 'session:started':
        case 'session:ended':
        case 'session:updated':
          if (event.payload.session?.id) dispatch({ type: 'session', session: event.payload.session })
          return false
        case 'agent:thinking':
        case 'agent:speaking':
        case 'agent:idle':
          dispatch({ type: 'agent', status: event.payload.status })
          return false
        case 'escalation:assigned':
          if (!event.payload.escalation?.id) return true
          dispatch({ type: 'escalation', escalation: event.payload.escalation, assignee: event.payload.assignee, live: true })
          return false
        case 'escalation:requested':
        case 'escalation:accepted':
        case 'escalation:resolved':
        case 'escalation:unavailable': {
          const escalation = event.payload.escalation
          if (!escalation?.id) return true
          dispatch({ type: 'escalation', escalation, assignee: undefined, live: true })
          // An assignee we have never seen a summary for (e.g. we missed escalation:assigned): re-sync.
          return Boolean(escalation.assignedTeamMemberId && !escalations[escalation.id]?.assignee)
        }
        case 'conversation:message':
          if (event.payload?.id) dispatch({ type: 'messages', items: [event.payload] })
          return false
        default:
          // Browser, analytics and human:* events are not needed here (LiveKit shows who is in the call).
          return false
      }
    },
    [escalations],
  )

  const current = useMemo(() => {
    let newest: SessionEscalation | null = null
    for (const item of Object.values(state.escalations)) {
      if (!newest || Date.parse(item.escalation.createdAt) > Date.parse(newest.escalation.createdAt)) newest = item
    }
    return newest
  }, [state.escalations])

  const hasActiveEscalation = useMemo(
    () => Object.values(state.escalations).some((item) => isActiveEscalationStatus(item.escalation.status)),
    [state.escalations],
  )

  const messages = useMemo(() => Object.values(state.messages).sort((a, b) => a.sequence - b.sequence), [state.messages])

  return { state, current, hasActiveEscalation, applySession, applyEscalations, applyEscalation, applyMessages, messages, applyEvent }
}
