import { useEffect, useState, type ReactNode } from 'react'
import { useParticipants } from '@livekit/components-react'
import { EXPERT_JOIN_TIMEOUT_SECONDS, type SessionEscalation } from '@metamate/shared'
import { Loader2, UserCheck, UserRound, UserX, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TEAM_ROLE_LABELS } from '@/lib/format'
import { cn } from '@/lib/utils'
import FollowUpScheduler from './FollowUpScheduler'
import { participantRole } from './participantRoles'

interface EscalationBannerProps {
  sessionId: string
  joinKey: string
  /** Newest escalation of the session (from useMeetingState). */
  current: SessionEscalation | null
  /** Escalation id that was just resolved live (backend-confirmed). */
  resumingId: string | null
  /** The prospect dismissed this (final) escalation's banner. */
  dismissed: boolean
  onDismiss: (escalationId: string) => void
  /** Prospect cancels a pending hand-off and continues with MetaMate (POST /escalations/:id/resolve). */
  onCancel: (escalationId: string) => Promise<void>
}

/** Re-renders every second while `active` (for the waiting countdown). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * The prospect's view of a hand-off. Every state comes from the backend escalation record
 * (escalation.status), except "has joined", which additionally requires the expert to actually be
 * in the LiveKit room. Nothing here changes backend state on its own; timeouts run on the server.
 *
 *   REQUESTED                        -> Finding the right teammate
 *   ASSIGNED                         -> Connecting you with <name> / waiting for them (countdown)
 *   ACCEPTED, in the room (LiveKit)  -> <name> has joined the call; MetaMate is listening
 *   ACCEPTED, not in the room        -> <name> dropped out or is still connecting on our side; waiting
 *   UNAVAILABLE                      -> Expert unavailable: continue or schedule
 *   RESOLVED (live, briefly)         -> MetaMate is resuming the demo
 */
export default function EscalationBanner(props: EscalationBannerProps) {
  const { current } = props
  const participants = useParticipants()
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const status = current?.escalation.status
  const now = useNow(status === 'ASSIGNED')

  // A new escalation starts from a clean slate.
  const currentId = current?.escalation.id
  useEffect(() => {
    setCancelError(null)
    setScheduling(false)
  }, [currentId])

  if (!current || !status) return null
  const { escalation, assignee } = current
  const memberId = escalation.assignedTeamMemberId
  const name = assignee?.name ?? 'a teammate'
  const roleLabel = assignee ? TEAM_ROLE_LABELS[assignee.role] : null
  const expertInCall = Boolean(memberId) && participants.some((p) => participantRole(p) === 'HUMAN' && p.identity === `human-${memberId}`)

  async function cancel() {
    if (cancelling) return
    setCancelling(true)
    setCancelError(null)
    try {
      await props.onCancel(escalation.id)
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : 'Could not cancel the request.')
    } finally {
      setCancelling(false)
    }
  }

  let tone: 'info' | 'success' | 'warning' = 'info'
  let icon = <Loader2 className="size-4 animate-spin" aria-hidden="true" />
  let title: string
  let detail: string | null = null
  let actions: ReactNode = null

  const cancelAction = (
    <Button size="sm" variant="outline" onClick={() => void cancel()} disabled={cancelling}>
      {cancelling ? 'Cancelling…' : 'Continue with MetaMate instead'}
    </Button>
  )

  switch (status) {
    case 'REQUESTED':
      title = 'Finding the right teammate…'
      break
    case 'ASSIGNED': {
      const deadline = Date.parse(escalation.createdAt) + EXPERT_JOIN_TIMEOUT_SECONDS * 1000
      const remaining = deadline - now
      title = `Connecting you with ${name}${roleLabel ? ` (${roleLabel})` : ''}`
      detail =
        remaining > 0
          ? `Waiting for ${assignee?.name ?? 'them'} to join. If they can't make it within ${formatRemaining(remaining)}, MetaMate will carry on.`
          : `Still waiting for ${assignee?.name ?? 'them'}…`
      icon = <UserRound className="size-4" aria-hidden="true" />
      actions = cancelAction
      break
    }
    case 'ACCEPTED':
      if (expertInCall) {
        tone = 'success'
        icon = <UserCheck className="size-4" aria-hidden="true" />
        title = `${name} has joined the call`
        detail = 'MetaMate is listening while you talk.'
      } else {
        // ACCEPTED is recorded when the server sees them in the room; this view may lag, or they dropped out.
        title = `Waiting for ${name} to (re)connect…`
        detail = "MetaMate stays quiet for now and carries on if they don't come back."
        actions = cancelAction
      }
      break
    case 'UNAVAILABLE':
      if (props.dismissed) return null
      tone = 'warning'
      icon = <UserX className="size-4" aria-hidden="true" />
      title = 'Expert unavailable — continue or schedule'
      detail = 'Nobody from the team can join right now. Your question has been recorded.'
      actions = (
        <>
          <Button size="sm" onClick={() => props.onDismiss(escalation.id)}>
            Continue with MetaMate
          </Button>
          <Button size="sm" variant="outline" onClick={() => setScheduling((open) => !open)} aria-expanded={scheduling}>
            Schedule a follow-up
          </Button>
        </>
      )
      break
    case 'RESOLVED':
      if (props.resumingId !== escalation.id) return null
      tone = 'success'
      icon = <Sparkles className="size-4" aria-hidden="true" />
      title = 'MetaMate is resuming the demo'
      break
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'mx-3 mt-3 rounded-lg border px-4 py-3 text-sm',
        tone === 'info' && 'border-sky-500/40 bg-sky-500/10',
        tone === 'success' && 'border-emerald-500/40 bg-emerald-500/10',
        tone === 'warning' && 'border-amber-500/50 bg-amber-500/10',
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 font-medium">
          {icon}
          {title}
        </span>
        {actions && <span className="ml-auto flex flex-wrap gap-2">{actions}</span>}
      </div>
      {detail && <p className="mt-1 opacity-80">{detail}</p>}
      {cancelError && (
        <p className="mt-1 text-destructive" role="alert">
          {cancelError}
        </p>
      )}
      {status === 'UNAVAILABLE' && scheduling && <FollowUpScheduler sessionId={props.sessionId} joinKey={props.joinKey} />}
    </div>
  )
}
