import type { TranscriptLine } from '@/common/lib/types'

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'failed'
/** What MetaMate is doing. 'silent' = a teammate has the floor and MetaMate is listening quietly. */
export type AiState = 'speaking' | 'listening' | 'thinking' | 'silent'
/** Hold-to-talk: 'holding' while pressed (or Space held); 'locked' after a quick tap (hands-free until sent). */
export type TalkState = 'idle' | 'holding' | 'locked'

export interface TeammateRef { id: string; name: string; role: string }

/** Escalation lifecycle, driven by the server. No component advances it on a timer. */
export type EscalationState =
  | { status: 'none' }
  | { status: 'requested'; topic: string; /** 0 checking calendars · 1 confirming · 2 preparing brief · 3 notifying */ step: 0 | 1 | 2 | 3 }
  | { status: 'assigned'; topic: string; teammate: TeammateRef }
  | { status: 'joined'; topic: string; teammate: TeammateRef }
  | { status: 'unavailable'; topic: string }
  | { status: 'handed-back'; teammate: TeammateRef; recap: string }

export interface Caption { speaker: TranscriptLine['speaker']; name: string; text: string }

export interface MeetingParticipant { id: string; name: string; subtitle: string; kind: 'client' | 'teammate'; micOn: boolean; speaking: boolean }
