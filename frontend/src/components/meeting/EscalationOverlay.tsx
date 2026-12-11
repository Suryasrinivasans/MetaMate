import { ArrowRight, Check } from 'lucide-react'
import type { Escalation, TeamMemberSummary } from '@metamate/shared'
import { Avatar, GlassOrb } from '@/components/mm/Orb'

const ROLE_NAMES: Record<string, string> = {
  SALES: 'Sales',
  BUSINESS_ANALYST: 'Business analyst',
  ACCOUNT_MANAGER: 'Account manager',
  PRODUCT_SPECIALIST: 'Product specialist',
  OPERATIONS: 'Operations',
}
export const roleName = (role: string): string => ROLE_NAMES[role] ?? role.charAt(0) + role.slice(1).toLowerCase().replace(/_/g, ' ')

/**
 * Hand-off progress. Each step is ticked only by a real backend state:
 * REQUESTED -> ASSIGNED (expert found, invite sent) -> teammate's LiveKit participant arrives.
 */
export default function EscalationOverlay({
  escalation,
  assignee,
  humanJoined,
}: {
  escalation: Escalation
  assignee: TeamMemberSummary | null
  humanJoined: boolean
}) {
  const assigned = escalation.status === 'ASSIGNED' || escalation.status === 'ACCEPTED'
  const first = assignee?.name.split(' ')[0] ?? 'them'
  const steps: Array<{ label: string; done: boolean }> = [
    { label: 'Request received', done: true },
    { label: assigned ? `${assignee?.name ?? 'A teammate'} is free now` : 'Finding the right teammate…', done: assigned },
    { label: assigned ? `Invite sent to ${first}` : 'Sending the invite', done: assigned },
    { label: humanJoined ? `${first} joined` : `Waiting for ${first} to join…`, done: humanJoined },
  ]
  const nowIndex = steps.findIndex((s) => !s.done)
  return (
    <div className="mm-esc" role="status" aria-live="polite">
      <div className="row" style={{ gap: 16, justifyContent: 'center' }}>
        <GlassOrb size={56} speaking label="MetaMate" />
        <ArrowRight size={22} color="#646464" aria-hidden="true" />
        {assignee ? <Avatar name={assignee.name} size={56} /> : <div className="mm-esc-ghost" aria-hidden="true" />}
      </div>
      <div className="h3" style={{ textAlign: 'center' }}>
        {assignee ? `Bringing in ${assignee.name}` : 'Bringing in a teammate'}
      </div>
      <div className="cap mut" style={{ textAlign: 'center' }}>
        {assignee ? roleName(assignee.role) : roleName(escalation.requiredRole)} · MetaMate keeps the demo going meanwhile
      </div>
      <ul className="steps" style={{ padding: 0 }}>
        {steps.map((s, k) => (
          <li key={s.label} className={s.done ? 'done' : k === nowIndex ? 'now' : ''}>
            <span className="dot">{s.done ? <Check size={12} className="ic" /> : null}</span>
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
