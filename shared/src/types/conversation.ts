/** AGENT = MetaMate AI, HUMAN = escalated team member. Same values as the DB enum. */
export const CONVERSATION_SPEAKERS = ['PROSPECT', 'AGENT', 'HUMAN', 'SYSTEM'] as const;
export type ConversationSpeaker = (typeof CONVERSATION_SPEAKERS)[number];

/** One transcript line. Text only: audio travels over LiveKit and is never stored here. */
export interface ConversationMessage {
  id: string;
  sessionId: string;
  /** Strictly increasing order within the transcript; sort by this, not by timestamp. */
  sequence: number;
  speaker: ConversationSpeaker;
  /** Display name resolved by the backend (prospect name, team member name, 'MetaMate'); null for SYSTEM. */
  speakerName: string | null;
  /** Set when speaker is HUMAN. */
  teamMemberId: string | null;
  text: string;
  /** ISO-8601 timestamp */
  timestamp: string;
}

/** MetaMate agent state shown in the demo room. Mirrors the agent:* events. */
export const AGENT_STATUSES = ['IDLE', 'THINKING', 'SPEAKING'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];
