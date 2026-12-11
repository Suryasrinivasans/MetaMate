import { Check, Clock, X } from 'lucide-react'
import type { TranscriptLine } from '@/common/lib/types'
import { Orb } from '@/common/components/Orb'
import { Button } from '@/common/components/Button'
import { TranscriptPanel } from '@/meeting/components/TranscriptPanel'

export interface HandoffBriefData {
  clientName: string
  company: string
  productName: string
  topic: string
  triggerQuestion: string
  covered: string[]
  caresAbout: string[]
  transcript: TranscriptLine[]
}

export interface HandoffBriefProps {
  brief: HandoffBriefData
  /** 'pending': teammate is being asked; 'joined': they're in the call (actions become the hand-back hint). */
  state: 'pending' | 'joined'
  onAccept: () => void
  onSnooze: () => void
  onDecline: () => void
  accepting?: boolean
}

/** The brief a Support teammate sees when MetaMate pulls them into a live demo. */
export function HandoffBrief({ brief: b, state, onAccept, onSnooze, onDecline, accepting }: HandoffBriefProps) {
  return (
    <section className="mm-brief" aria-label="Handoff brief">
      <div className={`mm-brief__banner ${state === 'joined' ? 'is-live' : ''}`}>
        <Orb size={40} label="" state={state === 'pending' ? 'speaking' : 'idle'} />
        <div className="mm-grow">
          <b>{state === 'pending' ? `MetaMate needs you: ${b.clientName} asked about ${b.topic}` : `You're live with ${b.clientName}`}</b>
          <p className="mm-caption">{b.productName} · {b.company} · {state === 'pending' ? 'live now' : 'say “MetaMate, continue” to hand back'}</p>
        </div>
        {state === 'pending' && (
          <div className="mm-brief__actions">
            <Button onClick={onAccept} loading={accepting} icon={<Check size={16} />}>Join call</Button>
            <Button variant="secondary" onClick={onSnooze} icon={<Clock size={16} />}>Snooze</Button>
            <Button variant="danger" onClick={onDecline} icon={<X size={16} />}>Decline</Button>
          </div>
        )}
      </div>
      <div className="mm-brief__grid">
        <dl className="mm-brief__facts">
          <div><dt>Why you were called</dt><dd>“{b.triggerQuestion}”</dd></div>
          <div><dt>What's been covered</dt><dd>{b.covered.length ? b.covered.join(' · ') : 'Just started'}</dd></div>
          <div><dt>What {b.clientName.split(' ')[0]} cares about</dt><dd>{b.caresAbout.join(' · ')}</dd></div>
        </dl>
        <TranscriptPanel lines={b.transcript} title="Transcript so far" maxHeight={260} />
      </div>
    </section>
  )
}
