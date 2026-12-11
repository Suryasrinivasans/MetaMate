import { Check, Mail, CalendarPlus, Sparkles } from 'lucide-react'
import { Avatar } from '@/common/components/Avatar'
import { Button } from '@/common/components/Button'
import type { EscalationState } from '@/meeting/types'

export interface EscalationOverlayProps {
  escalation: EscalationState
  /** Shown when nobody is free. */
  onEmailMe: () => void
  onBookFollowUp: () => void
  onContinueWithAi: () => void
}

const STEPS = ['Checking who is free', 'Confirming availability', 'Preparing the brief', 'Notifying']

/** "Finding a teammate" card over the product screen. Progress (step) comes from the server. */
export function EscalationOverlay({ escalation: e, onEmailMe, onBookFollowUp, onContinueWithAi }: EscalationOverlayProps) {
  if (e.status === 'requested') {
    return (
      <div className="mm-esc" role="status" aria-live="polite">
        <div className="mm-esc__ring"><Sparkles size={22} aria-hidden /></div>
        <h3 className="mm-h3">Bringing in a specialist</h3>
        <p className="mm-caption">For {e.topic}. MetaMate will brief them so you won't repeat yourself.</p>
        <ol className="mm-esc__steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i < e.step ? 'is-done' : i === e.step ? 'is-active' : ''}>
              <span className="mm-esc__ck" aria-hidden>{i < e.step ? <Check size={12} /> : i + 1}</span>{s}
              <span className="mm-sr-only">{i < e.step ? ' (done)' : i === e.step ? ' (in progress)' : ''}</span>
            </li>
          ))}
        </ol>
      </div>
    )
  }
  if (e.status === 'assigned') {
    return (
      <div className="mm-esc mm-esc--compact" role="status" aria-live="polite">
        <Avatar name={e.teammate.name} size={44} />
        <div className="mm-grow"><b>{e.teammate.name} is joining</b><p className="mm-caption">{e.teammate.role} · for {e.topic}</p></div>
        <span className="mm-esc__dots" aria-hidden><i /><i /><i /></span>
      </div>
    )
  }
  if (e.status === 'unavailable') {
    return (
      <div className="mm-esc" role="alert">
        <h3 className="mm-h3">No one is free right now</h3>
        <p className="mm-caption">The team is busy. Choose how you'd like to get an answer about {e.topic}.</p>
        <div className="mm-esc__opts">
          <Button variant="secondary" icon={<Mail size={16} />} onClick={onEmailMe}>Email me the answer</Button>
          <Button variant="secondary" icon={<CalendarPlus size={16} />} onClick={onBookFollowUp}>Book a call with the team</Button>
          <Button variant="dark" onClick={onContinueWithAi}>Keep going with MetaMate</Button>
        </div>
      </div>
    )
  }
  return null
}
