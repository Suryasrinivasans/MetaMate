import { useEffect, useState } from 'react'
import type { HandoffContext, SessionEscalation } from '@metamate/shared'
import { Button } from '@/components/ui/button'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { getHandoffContext } from '@/services/escalationApi'

interface ExpertHandoffPanelProps {
  /** Newest escalation assigned to this expert in this session, or null. */
  item: SessionEscalation | null
  joinKey: string
  /** POST /escalations/:id/accept (a new request while already in the call). */
  onAccept: (escalationId: string) => Promise<void>
  /** POST /escalations/:id/resolve: "Return to MetaMate". */
  onHandBack: (escalationId: string) => Promise<void>
}

type Briefing = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; context: HandoffContext }

/**
 * The invited expert's controls: the prospect's question, the AI briefing, and the hand-back button.
 * Every state shown is the backend escalation status; the agent is resumed by the backend, never here.
 */
export default function ExpertHandoffPanel({ item, joinKey, onAccept, onHandBack }: ExpertHandoffPanelProps) {
  const [busy, setBusy] = useState<'accept' | 'handback' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [briefing, setBriefing] = useState<Briefing>({ kind: 'idle' })
  const [showBriefing, setShowBriefing] = useState(false)
  const escalationId = item?.escalation.id ?? null

  // New hand-off: forget the previous one's briefing and errors.
  useEffect(() => {
    setBriefing({ kind: 'idle' })
    setShowBriefing(false)
    setError(null)
  }, [escalationId])

  useEffect(() => {
    if (!showBriefing || !escalationId || briefing.kind !== 'idle') return
    const controller = new AbortController()
    setBriefing({ kind: 'loading' })
    getHandoffContext(escalationId, joinKey, controller.signal)
      .then((context) => setBriefing({ kind: 'ready', context }))
      .catch((loadError: unknown) => {
        if (isAbortError(loadError)) return
        setBriefing({ kind: 'error', message: loadError instanceof ApiClientError ? loadError.message : 'Could not load the briefing.' })
      })
    return () => controller.abort()
    // briefing.kind is deliberately not a dependency: the load sets it, which must not abort the request.
  }, [showBriefing, escalationId, joinKey])

  async function run(kind: 'accept' | 'handback', action: () => Promise<void>) {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      await action()
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'That did not work. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  if (!item) {
    return (
      <section aria-label="Hand-off" className="rounded-lg border p-3 text-sm">
        <p className="text-muted-foreground">No open hand-off for you in this demo. You can leave the call any time.</p>
      </section>
    )
  }

  const { escalation } = item
  const status = escalation.status

  return (
    <section aria-labelledby="handoff-heading" className="space-y-2 rounded-lg border p-3 text-sm">
      <h2 id="handoff-heading" className="font-medium">
        {status === 'ACCEPTED' && 'You are handling this question'}
        {status === 'ASSIGNED' && 'New hand-off request'}
        {status === 'REQUESTED' && 'Hand-off requested'}
        {status === 'RESOLVED' && 'Handed back to MetaMate'}
        {status === 'UNAVAILABLE' && 'This request timed out'}
      </h2>
      <blockquote className="border-l-2 pl-2 italic">{escalation.question}</blockquote>
      {escalation.reason && <p className="text-muted-foreground">Why: {escalation.reason}</p>}

      {status === 'ASSIGNED' && (
        <Button size="sm" onClick={() => void run('accept', () => onAccept(escalation.id))} disabled={busy !== null}>
          {busy === 'accept' ? 'Accepting…' : 'Take over from MetaMate'}
        </Button>
      )}
      {(status === 'ACCEPTED' || status === 'ASSIGNED') && (
        <Button
          size="sm"
          variant={status === 'ACCEPTED' ? 'default' : 'outline'}
          onClick={() => void run('handback', () => onHandBack(escalation.id))}
          disabled={busy !== null}
        >
          {busy === 'handback' ? 'Handing back…' : 'Return to MetaMate'}
        </Button>
      )}
      {status === 'RESOLVED' && <p className="text-muted-foreground">MetaMate has resumed the demo. You can stay in the call or leave.</p>}
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}

      <div>
        <Button size="sm" variant="ghost" className="px-0" onClick={() => setShowBriefing((open) => !open)} aria-expanded={showBriefing}>
          {showBriefing ? 'Hide briefing' : 'Show briefing'}
        </Button>
        {showBriefing && briefing.kind === 'loading' && <p className="text-muted-foreground">Preparing the briefing…</p>}
        {showBriefing && briefing.kind === 'error' && <p className="text-destructive">{briefing.message}</p>}
        {showBriefing && briefing.kind === 'ready' && (
          <div className="mt-1 space-y-2">
            <p>
              <span className="font-medium">Likely interest:</span> {briefing.context.inferredInterest}
            </p>
            {briefing.context.coveredPath.length > 0 && (
              <div>
                <p className="font-medium">Shown so far</p>
                <ol className="list-decimal pl-5">
                  {briefing.context.coveredPath.map((step, index) => (
                    <li key={`${step.url}-${index}`}>{step.title || step.url}</li>
                  ))}
                </ol>
              </div>
            )}
            <div>
              <p className="font-medium">Recent conversation</p>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {briefing.context.transcript.slice(-10).map((message) => (
                  <li key={message.id}>
                    <span className="font-medium">{message.speakerName ?? message.speaker}:</span> {message.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
