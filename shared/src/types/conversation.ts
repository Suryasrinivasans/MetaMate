export const CONVERSATION_SPEAKERS = ['PROSPECT', 'AGENT', 'HUMAN', 'SYSTEM'] as const;
export type ConversationSpeaker = (typeof CONVERSATION_SPEAKERS)[number];

export interface ConversationMessage {
  id: string;
  sessionId: string;
  /** Strictly increasing order within the transcript; sort by this, not by timestamp. */
  sequence: number;
  speaker: ConversationSpeaker;
  /** Set when speaker is HUMAN. */
  teamMemberId: string | null;
  text: string;
  /** ISO-8601 timestamp */
  timestamp: string;
}
