import type { DemoAnalytics } from '../types/analytics.js';
import type {
  BrowserActionCompletedPayload,
  BrowserErrorPayload,
  BrowserNavigatingPayload,
  BrowserReadyPayload,
} from '../types/browser.js';
import type { AgentStatus, ConversationMessage } from '../types/conversation.js';
import type { DemoSession } from '../types/demoSession.js';
import type {
  EscalationAssignedPayload,
  EscalationEventPayload,
  HumanParticipantPayload,
} from '../types/escalation.js';

/**
 * Real-time application events sent over the session WebSocket (one session per client).
 * Audio/video does NOT travel over this channel; LiveKit handles media.
 * Producers are listed in docs/API_CONTRACTS.md.
 */
export const WS_EVENTS = {
  SESSION_INITIALIZING: 'session:initializing',
  SESSION_READY: 'session:ready',
  SESSION_STARTED: 'session:started',
  SESSION_ENDED: 'session:ended',
  SESSION_ERROR: 'session:error',

  AGENT_THINKING: 'agent:thinking',
  AGENT_SPEAKING: 'agent:speaking',
  AGENT_IDLE: 'agent:idle',
  /** The agent's text reply exists but its voice could not be generated or played. */
  AGENT_AUDIO_FAILED: 'agent:audio-failed',

  BROWSER_READY: 'browser:ready',
  BROWSER_NAVIGATING: 'browser:navigating',
  BROWSER_ACTION_COMPLETED: 'browser:action-completed',
  BROWSER_ERROR: 'browser:error',

  CONVERSATION_MESSAGE: 'conversation:message',

  ESCALATION_REQUESTED: 'escalation:requested',
  ESCALATION_ASSIGNED: 'escalation:assigned',
  ESCALATION_ACCEPTED: 'escalation:accepted',
  ESCALATION_RESOLVED: 'escalation:resolved',

  HUMAN_JOINED: 'human:joined',
  HUMAN_LEFT: 'human:left',

  ANALYTICS_GENERATING: 'analytics:generating',
  ANALYTICS_READY: 'analytics:ready',
} as const;

export type WebSocketEventType = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

/** session:* lifecycle events carry the session after the change. */
export interface SessionLifecyclePayload {
  session: DemoSession;
}

/** session:error. `message` is user-safe. */
export interface SessionErrorPayload {
  code: string;
  message: string;
}

/** agent:thinking / agent:speaking / agent:idle */
export interface AgentStatusPayload {
  status: AgentStatus;
}

/** agent:audio-failed. The text reply is still delivered via conversation:message. */
export interface AgentAudioFailedPayload {
  message: string;
  /** Providers that were tried, in order, e.g. ['openai', 'gemini']. */
  providers: string[];
}

/** analytics:ready */
export interface AnalyticsReadyPayload {
  analytics: DemoAnalytics;
}

/** Payload type for each event. Adding an event = add it to WS_EVENTS and here. */
export interface WebSocketEventPayloads {
  'session:initializing': SessionLifecyclePayload;
  'session:ready': SessionLifecyclePayload;
  'session:started': SessionLifecyclePayload;
  'session:ended': SessionLifecyclePayload;
  'session:error': SessionErrorPayload;

  'agent:thinking': AgentStatusPayload;
  'agent:speaking': AgentStatusPayload;
  'agent:idle': AgentStatusPayload;
  'agent:audio-failed': AgentAudioFailedPayload;

  'browser:ready': BrowserReadyPayload;
  'browser:navigating': BrowserNavigatingPayload;
  'browser:action-completed': BrowserActionCompletedPayload;
  'browser:error': BrowserErrorPayload;

  'conversation:message': ConversationMessage;

  'escalation:requested': EscalationEventPayload;
  'escalation:assigned': EscalationAssignedPayload;
  'escalation:accepted': EscalationEventPayload;
  'escalation:resolved': EscalationEventPayload;

  'human:joined': HumanParticipantPayload;
  'human:left': HumanParticipantPayload;

  'analytics:generating': Record<string, never>;
  'analytics:ready': AnalyticsReadyPayload;
}

/** Envelope for every WebSocket event. Payload shape depends on the event type. */
export interface WebSocketEvent<TPayload = unknown> {
  type: WebSocketEventType;
  sessionId: string;
  /** ISO-8601 timestamp */
  timestamp: string;
  payload: TPayload;
}

/** Envelope with the payload typed for one specific event type. */
export interface TypedWebSocketEvent<TType extends WebSocketEventType> extends WebSocketEvent<
  WebSocketEventPayloads[TType]
> {
  type: TType;
}

/**
 * Discriminated union of every event. `switch (event.type)` narrows `event.payload`.
 */
export type SessionWebSocketEvent = {
  [TType in WebSocketEventType]: TypedWebSocketEvent<TType>;
}[WebSocketEventType];
