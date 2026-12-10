/**
 * Real-time application events sent over the session WebSocket.
 * Audio/video does NOT travel over this channel; LiveKit handles media.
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

  BROWSER_READY: 'browser:ready',
  BROWSER_NAVIGATING: 'browser:navigating',
  BROWSER_ACTION_COMPLETED: 'browser:action-completed',
  BROWSER_ERROR: 'browser:error',

  CONVERSATION_MESSAGE: 'conversation:message',

  ESCALATION_REQUESTED: 'escalation:requested',
  ESCALATION_ASSIGNED: 'escalation:assigned',
  ESCALATION_ACCEPTED: 'escalation:accepted',
  ESCALATION_RESOLVED: 'escalation:resolved',

  ANALYTICS_GENERATING: 'analytics:generating',
  ANALYTICS_READY: 'analytics:ready',
} as const;

export type WebSocketEventType = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

/** Envelope for every WebSocket event. Payload shape depends on the event type. */
export interface WebSocketEvent<TPayload = unknown> {
  type: WebSocketEventType;
  sessionId: string;
  /** ISO-8601 timestamp */
  timestamp: string;
  payload: TPayload;
}
