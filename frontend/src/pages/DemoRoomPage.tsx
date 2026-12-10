import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { LiveKitRoom } from '@livekit/components-react'
import '@livekit/components-styles'
import { DisconnectReason, MediaDeviceFailure } from 'livekit-client'
import { isTerminalSessionStatus, type DemoSession, type LiveKitConnection, type ParticipantRole } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import MeetingView from '@/components/meeting/MeetingView'
import { SessionStatusBadge } from '@/components/meeting/SessionStatusBadge'
import { ROLE_LABELS } from '@/components/meeting/participantRoles'
import { Button } from '@/components/ui/button'
import { forgetJoinKey, loadJoinKey } from '@/lib/joinKeyStore'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { endDemoSession, getDemoSession, joinDemoSession, startDemoSession } from '@/services/demoSessionApi'
import { getProduct } from '@/services/productApi'
import type { DemoRoomEntryState } from './DemoRequestPage'

type Phase =
  | { kind: 'lobby' }
  | { kind: 'joining' }
  | { kind: 'in-room'; connection: LiveKitConnection; role: ParticipantRole }
  | { kind: 'left' }
  | { kind: 'disconnected'; message: string }
  | { kind: 'ended' }

const STATUS_POLL_MS = 5000

function mediaFailureMessage(failure: MediaDeviceFailure | undefined, kind: MediaDeviceKind | undefined): string {
  const device = kind === 'audioinput' ? 'microphone' : kind === 'videoinput' ? 'camera' : 'camera or microphone'
  switch (failure) {
    case MediaDeviceFailure.PermissionDenied:
      return `Access to your ${device} was blocked. Allow it in the browser's site settings, then turn it on again. You can still watch and listen.`
    case MediaDeviceFailure.NotFound:
      return `No ${device} was found. You can still watch and listen.`
    case MediaDeviceFailure.DeviceInUse:
      return `Your ${device} is being used by another app. Close it and try again.`
    default:
      return `Your ${device} couldn't be started. You can still watch and listen.`
  }
}

/** Live demo meeting (real LiveKit room). Status always comes from the backend; nothing is simulated. */
export default function DemoRoomPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [entry] = useState(() => (location.state as DemoRoomEntryState | null) ?? null)
  const [joinKey] = useState(() => loadJoinKey(id))
  const [session, setSession] = useState<DemoSession | null>(null)
  const [loadError, setLoadError] = useState<ApiClientError | null>(null)
  const [productName, setProductName] = useState<string | null>(entry?.productName ?? null)
  const [phase, setPhase] = useState<Phase>({ kind: 'lobby' })
  const [actionError, setActionError] = useState<string | null>(null)
  const [mediaWarning, setMediaWarning] = useState<string | null>(null)
  const [busy, setBusy] = useState<'start' | 'end' | null>(null)
  const autoJoinTried = useRef(false)
  const leavingOnPurpose = useRef(false)

  // The auto-join hint is one-time: a reload shows the lobby (a click is needed for media anyway).
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  const refreshSession = useCallback(async (signal?: AbortSignal) => {
    const latest = await getDemoSession(id, signal)
    setSession(latest)
    return latest
  }, [id])

  // Initial load + product name.
  useEffect(() => {
    const controller = new AbortController()
    refreshSession(controller.signal)
      .then((latest) => {
        if (isTerminalSessionStatus(latest.status)) setPhase({ kind: 'ended' })
        if (!entry?.productName) {
          getProduct(latest.productId, controller.signal).then((p) => setProductName(p.name)).catch(() => undefined)
        }
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(error instanceof ApiClientError ? error : new ApiClientError('INTERNAL_ERROR', 'Could not load this demo.'))
      })
    return () => controller.abort()
  }, [refreshSession, entry?.productName])

  // Keep the real status in view (escalation/agent changes come from the backend). WebSocket replaces this later.
  useEffect(() => {
    if (phase.kind !== 'in-room') return
    const timer = setInterval(() => {
      refreshSession()
        .then((latest) => {
          if (isTerminalSessionStatus(latest.status)) setPhase({ kind: 'ended' })
        })
        .catch(() => undefined)
    }, STATUS_POLL_MS)
    return () => clearInterval(timer)
  }, [phase.kind, refreshSession])

  const join = useCallback(async () => {
    if (!joinKey) return
    setActionError(null)
    setMediaWarning(null)
    setPhase({ kind: 'joining' })
    try {
      const result = await joinDemoSession(id, joinKey)
      setSession(result.session)
      leavingOnPurpose.current = false
      setPhase({ kind: 'in-room', connection: result.livekit, role: result.role })
    } catch (error) {
      const apiError = error instanceof ApiClientError ? error : null
      if (apiError?.code === 'SESSION_ENDED') {
        setPhase({ kind: 'ended' })
        void refreshSession().catch(() => undefined)
        return
      }
      setActionError(apiError?.message ?? 'Could not join the meeting.')
      setPhase({ kind: 'lobby' })
    }
  }, [id, joinKey, refreshSession])

  // Arriving straight from "Start demo": that click is the user gesture, so join immediately.
  useEffect(() => {
    if (entry?.autoJoin && session && !autoJoinTried.current && phase.kind === 'lobby' && !isTerminalSessionStatus(session.status)) {
      autoJoinTried.current = true
      void join()
    }
  }, [entry?.autoJoin, session, phase.kind, join])

  async function handleStart() {
    if (!joinKey || busy) return
    setBusy('start')
    setActionError(null)
    try {
      setSession(await startDemoSession(id, joinKey))
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not start the demo.')
    } finally {
      setBusy(null)
    }
  }

  /** Ends the demo for everyone: the backend closes the room, which disconnects all participants. */
  async function handleEnd() {
    if (!joinKey || busy) return
    if (!window.confirm('End the demo for everyone? This closes the meeting.')) return
    setBusy('end')
    setActionError(null)
    try {
      leavingOnPurpose.current = true
      setSession(await endDemoSession(id, joinKey))
      forgetJoinKey(id)
      setPhase({ kind: 'ended' })
    } catch (error) {
      leavingOnPurpose.current = false
      setActionError(error instanceof Error ? error.message : 'Could not end the demo.')
    } finally {
      setBusy(null)
    }
  }

  /** Leaves the call only; the demo keeps running and this tab can rejoin. */
  function handleLeave() {
    leavingOnPurpose.current = true
    setPhase({ kind: 'left' })
  }

  function handleDisconnected(reason?: DisconnectReason) {
    if (leavingOnPurpose.current) return
    if (reason === DisconnectReason.ROOM_DELETED) {
      setPhase({ kind: 'ended' })
      void refreshSession().catch(() => undefined)
      return
    }
    if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
      setPhase({ kind: 'disconnected', message: 'You joined this demo from another tab or device, so this one was disconnected.' })
      return
    }
    setPhase({ kind: 'disconnected', message: 'The connection to the meeting was lost.' })
  }

  // ---------- Render ----------

  const header = (
    <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
      <Link to="/" className="font-semibold tracking-tight">MetaMate</Link>
      <span className="text-muted-foreground" aria-hidden="true">/</span>
      <h1 className="text-sm font-medium">{productName ?? 'Product demo'}</h1>
      {session && <SessionStatusBadge status={session.status} />}
      {phase.kind === 'in-room' && <span className="ml-auto text-xs text-muted-foreground">Joined as {ROLE_LABELS[phase.role]}</span>}
    </header>
  )

  const centered = (children: React.ReactNode) => (
    <div className="flex min-h-screen flex-col bg-background">
      {header}
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-4 py-10">{children}</main>
    </div>
  )

  if (loadError) {
    return centered(
      <ErrorMessage
        title={loadError.code === 'NOT_FOUND' ? 'Demo not found' : loadError.code === 'VALIDATION_ERROR' ? 'Invalid demo link' : "Couldn't load the demo"}
        message={loadError.message}
      />,
    )
  }
  if (!session) return centered(<LoadingSpinner label="Loading demo…" />)

  if (phase.kind === 'ended') {
    return centered(
      <div className="space-y-3 text-center">
        <h2 className="text-xl font-semibold">This demo has ended</h2>
        <p className="text-sm text-muted-foreground">
          {session.status === 'FAILED' ? `It stopped because of a problem: ${session.failureReason ?? 'unknown error'}` : 'Thanks for joining.'}
        </p>
        <Button asChild variant="outline">
          <Link to="/demo">Start another demo</Link>
        </Button>
      </div>,
    )
  }

  if (!joinKey) {
    return centered(
      <ErrorMessage
        title="Can't join from this tab"
        message="This demo's join link was opened in a different tab or has been cleared. Start a new demo to get a fresh meeting."
      >
        <Button asChild variant="outline" size="sm" className="mt-2">
          <Link to="/demo">Start a new demo</Link>
        </Button>
      </ErrorMessage>,
    )
  }

  if (phase.kind !== 'in-room') {
    const title = phase.kind === 'left' ? 'You left the meeting' : phase.kind === 'disconnected' ? 'Disconnected' : 'Ready to join?'
    const text =
      phase.kind === 'left'
        ? 'The demo is still running. You can rejoin any time from this tab.'
        : phase.kind === 'disconnected'
          ? phase.message
          : 'Your browser will ask to use your camera and microphone.'
    return centered(
      <div className="space-y-4 text-center">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
        {actionError && <ErrorMessage title="Couldn't join" message={actionError} />}
        <Button onClick={() => void join()} disabled={phase.kind === 'joining'}>
          {phase.kind === 'joining' ? 'Joining…' : phase.kind === 'lobby' ? 'Join meeting' : 'Rejoin meeting'}
        </Button>
      </div>,
    )
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      {header}
      <LiveKitRoom
        serverUrl={phase.connection.serverUrl}
        token={phase.connection.participantToken}
        connect
        audio
        video
        data-lk-theme="default"
        className="flex min-h-0 flex-1 flex-col"
        onDisconnected={handleDisconnected}
        onError={(error) => setActionError(error.message || 'Meeting connection error.')}
        onMediaDeviceFailure={(failure, kind) => setMediaWarning(mediaFailureMessage(failure, kind))}
      >
        <MeetingView
          session={session}
          role={phase.role}
          busy={busy}
          error={actionError}
          mediaWarning={mediaWarning}
          onDismissMediaWarning={() => setMediaWarning(null)}
          onStart={() => void handleStart()}
          onLeave={handleLeave}
          onEnd={() => void handleEnd()}
        />
      </LiveKitRoom>
    </div>
  )
}
