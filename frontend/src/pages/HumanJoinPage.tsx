import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { ExpertInvitation } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime, TEAM_ROLE_LABELS } from '@/lib/format'
import { forgetJoinKey, loadJoinKey, saveJoinKey } from '@/lib/joinKeyStore'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { acceptEscalation, getExpertInvitation } from '@/services/escalationApi'
import type { DemoRoomEntryState } from './DemoRequestPage'

/** Reads the invitation key from the #fragment once, then removes it from the address bar and history. */
function consumeInviteKey(sessionId: string): string | null {
  const invite = new URLSearchParams(window.location.hash.slice(1)).get('invite')
  if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  if (invite) {
    saveJoinKey(sessionId, invite)
    return invite
  }
  // Reload after the fragment was removed: the key is in this tab's storage.
  return loadJoinKey(sessionId)
}

type View =
  | { kind: 'loading' }
  | { kind: 'error'; title: string; message: string }
  | { kind: 'ready'; invitation: ExpertInvitation }

function errorView(error: unknown): View {
  const apiError = error instanceof ApiClientError ? error : null
  switch (apiError?.code) {
    case 'INVALID_JOIN_KEY':
    case 'FORBIDDEN':
      return { kind: 'error', title: 'Invitation not valid', message: 'This invitation link is invalid or has expired. Ask the MetaMate operator for a new one.' }
    case 'SESSION_ENDED':
      return { kind: 'error', title: 'This demo has ended', message: 'The prospect has already left, so there is nothing to join.' }
    case 'NOT_FOUND':
    case 'VALIDATION_ERROR':
    case 'INVALID_ID':
      return { kind: 'error', title: 'Demo not found', message: 'This invitation does not point to an existing demo.' }
    default:
      return { kind: 'error', title: "Couldn't open the invitation", message: apiError?.message ?? 'Please try again.' }
  }
}

/**
 * Invitation landing for an invited expert: /join/:sessionId#invite=<joinKey>.
 * The key lives in the #fragment (never sent to any server, never in logs or referrers); it is moved
 * into this tab's sessionStorage and stripped from the URL. The backend verifies it (signature, expiry,
 * session, team member) on every call. Flow: preview -> explicit "Accept and join" -> the existing
 * meeting room joins the SAME LiveKit room as the prospect, as role HUMAN.
 */
export default function HumanJoinPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [joinKey] = useState(() => consumeInviteKey(id))
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [accepting, setAccepting] = useState(false)
  const [acceptError, setAcceptError] = useState<string | null>(null)

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!joinKey) return
      try {
        setView({ kind: 'ready', invitation: await getExpertInvitation(id, joinKey, signal) })
      } catch (error) {
        if (isAbortError(error)) return
        const next = errorView(error)
        if (error instanceof ApiClientError && (error.code === 'INVALID_JOIN_KEY' || error.code === 'SESSION_ENDED')) forgetJoinKey(id)
        setView(next)
      }
    },
    [id, joinKey],
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  async function acceptAndJoin(invitation: ExpertInvitation) {
    if (!joinKey || !invitation.escalation || accepting) return
    setAccepting(true)
    setAcceptError(null)
    try {
      await acceptEscalation(invitation.escalation.id, joinKey)
      const state: DemoRoomEntryState = { autoJoin: true, productName: invitation.productName }
      navigate(`/demo/${id}`, { replace: true, state })
    } catch (error) {
      setAcceptError(error instanceof ApiClientError ? error.message : 'Could not accept the request.')
      // The request may have been cancelled or timed out meanwhile: show the current state.
      void load()
      setAccepting(false)
    }
  }

  const page = (children: React.ReactNode) => <div className="mx-auto max-w-lg px-4 py-16">{children}</div>

  if (!joinKey) {
    return page(
      <ErrorMessage title="Incomplete invitation link" message="This link is missing its invitation code. Open the full link from your invitation, or ask for a new one.">
        <Link to="/" className="mt-2 inline-block text-sm underline">
          Go to MetaMate
        </Link>
      </ErrorMessage>,
    )
  }
  if (view.kind === 'loading') return <LoadingSpinner label="Checking your invitation…" />
  if (view.kind === 'error') return page(<ErrorMessage title={view.title} message={view.message} />)

  const { invitation } = view
  const escalation = invitation.escalation
  const prospect = invitation.prospect.company ? `${invitation.prospect.name} (${invitation.prospect.company})` : invitation.prospect.name

  return page(
    <Card>
      <CardHeader>
        <CardTitle>Hi {invitation.teamMember.name}</CardTitle>
        <CardDescription>
          {prospect} is in a live demo of {invitation.productName} and MetaMate asked for {TEAM_ROLE_LABELS[invitation.teamMember.role].toLowerCase()} help.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {escalation ? (
          <>
            <div>
              <p className="font-medium">Their question</p>
              <blockquote className="mt-1 border-l-2 pl-2 italic">{escalation.question}</blockquote>
              <p className="mt-1 text-muted-foreground">Requested {formatDateTime(escalation.createdAt)}</p>
            </div>
            {acceptError && <ErrorMessage title="Couldn't accept" message={acceptError} />}
            <Button onClick={() => void acceptAndJoin(invitation)} disabled={accepting} className="w-full">
              {accepting ? 'Joining…' : escalation.status === 'ACCEPTED' ? 'Rejoin the call' : 'Accept and join the call'}
            </Button>
            <p className="text-muted-foreground">
              You'll join the prospect's existing call with your camera and microphone. MetaMate stays quiet while you talk; use "Return to MetaMate" when
              you're done.
            </p>
          </>
        ) : (
          <ErrorMessage
            title="No open request"
            message="There is no open hand-off for you in this demo any more: it was handed back, cancelled or timed out."
            onRetry={() => void load()}
          />
        )}
      </CardContent>
    </Card>,
  )
}
