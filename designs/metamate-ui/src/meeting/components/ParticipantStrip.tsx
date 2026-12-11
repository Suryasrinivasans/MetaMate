import { Mic, MicOff, AudioLines, Pause } from 'lucide-react'
import { Orb } from '@/common/components/Orb'
import { Avatar } from '@/common/components/Avatar'
import { AvatarStack } from '@/common/components/AvatarStack'
import type { AiState, EscalationState, MeetingParticipant, TalkState } from '@/meeting/types'

export interface ParticipantStripProps {
  aiState: AiState
  talk: TalkState
  client: MeetingParticipant
  teammate?: MeetingParticipant | null
  escalation: EscalationState
  /** Specialists on call for this product (shown when no teammate is in the call). */
  onCallNames: string[]
}

export function ParticipantStrip({ aiState, talk, client, teammate, escalation, onCallNames }: ParticipantStripProps) {
  const listening = talk !== 'idle'
  const aiTag = listening ? 'Paused' : aiState === 'speaking' ? 'Speaking' : aiState === 'silent' ? 'Listening' : aiState === 'thinking' ? 'Thinking' : null
  return (
    <div className="mm-pstrip" role="list" aria-label="Participants">
      <div role="listitem" className={`mm-ptile ${aiState === 'speaking' && !listening ? 'is-speaking' : ''} ${listening ? 'is-paused' : ''}`}>
        {aiTag && <span className="mm-ptile__tag">{listening ? <Pause size={12} aria-hidden /> : <AudioLines size={12} aria-hidden />}{aiTag}</span>}
        <Orb size={48} label="" state={listening ? 'listening' : aiState === 'speaking' ? 'speaking' : 'idle'} />
        <div className="mm-ptile__name"><b>MetaMate</b><span>{aiState === 'silent' ? 'Listening quietly' : listening ? 'Listening to you' : 'AI demo guide'}</span></div>
      </div>
      <div role="listitem" className={`mm-ptile ${listening || client.speaking ? 'is-speaking' : ''}`}>
        <span className="mm-ptile__tag mm-ptile__tag--plain">{client.micOn ? <Mic size={12} aria-label="Mic on" /> : <MicOff size={12} aria-label="Mic off" />}</span>
        <Avatar name={client.name} size={48} />
        <div className="mm-ptile__name"><b className="mm-truncate">{client.name} (You)</b><span className="mm-truncate">{client.subtitle}</span></div>
      </div>
      {teammate ? (
        <div role="listitem" className={`mm-ptile ${teammate.speaking ? 'is-speaking' : ''}`}>
          {teammate.speaking && <span className="mm-ptile__tag"><AudioLines size={12} aria-hidden />Speaking</span>}
          <Avatar name={teammate.name} size={48} />
          <div className="mm-ptile__name"><b className="mm-truncate">{teammate.name}</b><span className="mm-truncate">{teammate.subtitle}</span></div>
        </div>
      ) : escalation.status === 'assigned' ? (
        <div role="listitem" className="mm-ptile is-empty">
          <span className="mm-ptile__tag mm-ptile__tag--muted">Joining…</span>
          <Avatar name={escalation.teammate.name} size={48} />
          <div className="mm-ptile__name"><b className="mm-truncate">{escalation.teammate.name}</b><span className="mm-truncate">{escalation.teammate.role}</span></div>
        </div>
      ) : (
        <div role="listitem" className="mm-ptile is-empty">
          <span className="mm-ptile__tag mm-ptile__tag--muted">On call</span>
          {onCallNames.length ? <AvatarStack names={onCallNames} size={36} /> : <span className="mm-ptile__none" aria-hidden>?</span>}
          <div className="mm-ptile__name"><b>{onCallNames.length ? `${onCallNames.length} specialist${onCallNames.length === 1 ? '' : 's'} on call` : 'No specialists on call'}</b><span>{onCallNames.length ? 'Ask for a human anytime' : 'MetaMate will follow up by email'}</span></div>
        </div>
      )}
    </div>
  )
}
