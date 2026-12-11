import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { LiveKitRoom } from '@livekit/components-react'
import { DisconnectReason, MediaDeviceFailure } from 'livekit-client'
import { isTerminalSessionStatus, type DemoLobby, type HandoffBundle, type LiveKitConnection, type ParticipantRole } from '@metamate/shared'
import CloseScreen from '@/components/meeting/CloseScreen'
import LiveMeeting from '@/components/meeting/LiveMeeting'
import ProspectLobby from '@/components/meeting/ProspectLobby'
import { Modal, PageLoading } from '@/components/mm/ui'
import { StandaloneShell } from '@/components/shell/Shells'
import { forgetJoinKey, loadJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { endDemoSession, getHandoff, getLobby, joinDemoSession, startDemoSession } from '@/services/demoSessionApi'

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

function loadErrorText(error: ApiClientError): { title: string; text: string } {
  if (error.code === 'INVALID_JOIN_KEY' || error.code === 'AUTH_REQUIRED' || error.code === 'FORBIDDEN')
    return { title: 'This link has expired', text: 'Ask the person who invited you for a new link.' }
  if (error.code === 'NOT_FOUND') return { title: 'Demo not found', text: 'Check the link, or ask for a new one.' }
  return { title: 'Couldn’t open the demo', text: error.message }
}

/**
 * /demo/:id for link holders. Prospect: lobby -> live -> close. Invited teammate: brief -> live.
 * Every state comes from the backend or LiveKit; nothing is simulated.
 */
export default function DemoRoomPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [entry] = useState(() => (location.state as DemoRoomEntryState | null) ?? null)
  const [joinKey] = useState(() => loadJoinKey(id))
  const [lobby, setLobby] = useState<DemoLobby | null>(null)
  const [loadError, setLoadError] = useState<ApiClientError | null>(null)
  const [handoff, setHandoff] = useState<HandoffBundle | null>(null)
  const [handoffError, setHandoffError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'lobby' })
  const [actionError, setActionError] = useState<string | null>(null)
  const [mediaWarning, setMediaWarning] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [ending, setEnding] = useState(false)
  const autoJoinTried = useRef(false)
  const leavingOnPurpose = useRef(false)

  // The auto-join hint is one-time: a reload shows the lobby (a click is needed for media anyway).
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  const refreshLobby = useCallback(
    async (signal?: AbortSignal) => {
      if (!joinKey) throw new ApiClientError('AUTH_REQUIRED', 'Missing join key')
      const latest = await getLobby(id, joinKey, signal)
      setLobby(latest)
      if (isTerminalSessionStatus(latest.status)) setPhase({ kind: 'ended' })
      return latest
    },
    [id, joinKey],
  )

  // Initial load (+ the teammate's brief).
  useEffect(() => {
    if (!joinKey) return
    const controller = new AbortController()
    refreshLobby(controller.signal)
      .then((latest) => {
        if (latest.role !== 'HUMAN' || isTerminalSessionStatus(latest.status)) return
        getHandoff(id, joinKey, controller.signal)
          .then(setHandoff)
          .catch((error: unknown) => {
            if (!isAbortError(error)) setHandoffError('The handoff brief isn’t available, but you can still join the call.')
          })
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(error instanceof ApiClientError ? error : new ApiClientError('INTERNAL_ERROR', 'Could not load this demo.'))
      })
    return () => controller.abort()
  }, [id, joinKey, refreshLobby])

  // Safety-net status poll while in the room (live events arrive over LiveKit data messages).
  useEffect(() => {
    if (phase.kind !== 'in-room') return
    const timer = window.setInterval(() => void refreshLobby().catch(() => undefined), STATUS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [phase.kind, refreshLobby])

  const join = useCallback(async () => {
    if (!joinKey) return
    setActionError(null)
    setMediaWarning(null)
    setPhase({ kind: 'joining' })
    try {
      const result = await joinDemoSession(id, joinKey)
      leavingOnPurpose.current = false
      setPhase({ kind: 'in-room', connection: result.livekit, role: result.role })
      // The prospect arriving starts the demo (READY -> IN_PROGRESS starts MetaMate). Idempotent.
      if (result.role === 'PROSPECT' && result.session.status === 'READY') {
        startDemoSession(id, joinKey)
          .then(() => refreshLobby())
          .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'MetaMate could not start the demo.'))
      }
    } catch (error) {
      const apiError = error instanceof ApiClientError ? error : null
      if (apiError?.code === 'SESSION_ENDED') {
        setPhase({ kind: 'ended' })
        void refreshLobby().catch(() => undefined)
        return
      }
      setActionError(apiError?.message ?? 'Could not join the call.')
      setPhase({ kind: 'lobby' })
    }
  }, [id, joinKey, refreshLobby])

  // Arriving from an in-app "Start test call": that click is the user gesture, so join immediately.
  useEffect(() => {
    if (entry?.autoJoin && lobby && !autoJoinTried.current && phase.kind === 'lobby' && !isTerminalSessionStatus(lobby.status)) {
      autoJoinTried.current = true
      void join()
    }
  }, [entry?.autoJoin, lobby, phase.kind, join])

  /** Ends the demo for everyone: the backend closes the room, which disconnects all participants. */
  async function handleEnd() {
    if (!joinKey || ending) return
    setEnding(true)
    setActionError(null)
    try {
      leavingOnPurpose.current = true
      await endDemoSession(id, joinKey)
      setConfirmLeave(false)
      setPhase({ kind: 'ended' })
      void refreshLobby().catch(() => undefined)
    } catch (error) {
      leavingOnPurpose.current = false
      setActionError(error instanceof Error ? error.message : 'Could not end the demo.')
      setConfirmLeave(false)
    } finally {
      setEnding(false)
    }
  }

  /** Leaves the call only; the demo keeps running and this tab can rejoin. */
  function handleLeave() {
    leavingOnPurpose.current = true
    setConfirmLeave(false)
    setPhase({ kind: 'left' })
  }

  function handleDisconnected(reason?: DisconnectReason) {
    if (leavingOnPurpose.current) return
    if (reason === DisconnectReason.ROOM_DELETED) {
      setPhase({ kind: 'ended' })
      void refreshLobby().catch(() => undefined)
      return
    }
    if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
      setPhase({ kind: 'disconnected', message: 'You joined this demo from another tab or device, so this one was disconnected.' })
      return
    }
    setPhase({ kind: 'disconnected', message: 'The connection to the call was lost. Rejoin to carry on where you left off.' })
  }

  // Forget the key once the demo is over (the close screen keeps it in memory for feedback).
  useEffect(() => {
    if (phase.kind === 'ended') forgetJoinKey(id)
  }, [phase.kind, id])

  // ---------- Render ----------

  const message = (title: string, text: string) => (
    <StandaloneShell>
      <div className="mm-message">
        <h1 className="h2">{title}</h1>
        <p className="mut">{text}</p>
      </div>
    </StandaloneShell>
  )

  if (!joinKey) return message('Open your invitation link', 'This tab doesn’t have a join link for this demo. Open the full link from your invitation again.')
  if (loadError) {
    const { title, text } = loadErrorText(loadError)
    return message(title, text)
  }
  if (!lobby) return <PageLoading label="Opening your demo…" />

  if (phase.kind === 'ended') {
    if (lobby.role === 'HUMAN') return message('The demo has ended', 'Thanks for stepping in. The call notes are in your dashboard.')
    return (
      <StandaloneShell>
        <CloseScreen sessionId={id} joinKey={joinKey} productName={lobby.product.name} failed={lobby.status === 'FAILED'} failureReason={null} />
      </StandaloneShell>
    )
  }

  if (phase.kind !== 'in-room') {
    return (
      <StandaloneShell>
        <ProspectLobby
          lobby={lobby}
          handoff={handoff}
          handoffError={handoffError}
          joining={phase.kind === 'joining'}
          title={phase.kind === 'left' ? 'You left the call' : phase.kind === 'disconnected' ? 'Disconnected' : undefined}
          message={phase.kind === 'left' ? 'The demo is still running. You can rejoin any time from this tab.' : phase.kind === 'disconnected' ? phase.message : null}
          error={actionError}
          onJoin={() => void join()}
        />
      </StandaloneShell>
    )
  }

  return (
    <StandaloneShell>
      <LiveKitRoom
        serverUrl={phase.connection.serverUrl}
        token={phase.connection.participantToken}
        connect
        audio
        video
        onDisconnected={handleDisconnected}
        onError={(error) => setActionError(error.message || 'Call connection error.')}
        onMediaDeviceFailure={(failure, kind) => setMediaWarning(mediaFailureMessage(failure, kind))}
      >
        <LiveMeeting
          lobby={lobby}
          role={phase.role}
          joinKey={joinKey}
          status={lobby.status}
          handoff={handoff}
          error={actionError}
          mediaWarning={mediaWarning}
          onDismissMediaWarning={() => setMediaWarning(null)}
          onLeave={() => (phase.role === 'PROSPECT' ? setConfirmLeave(true) : handleLeave())}
        />
      </LiveKitRoom>
      <Modal open={confirmLeave} onOpenChange={setConfirmLeave} title="Leave the demo?" description="Leaving keeps the demo open so you can rejoin. Ending closes it for everyone.">
        <div className="mm-actions">
          <button type="button" className="ghost" onClick={() => setConfirmLeave(false)} disabled={ending}>
            Stay
          </button>
          <button type="button" className="ghost" onClick={handleLeave} disabled={ending}>
            Just leave
          </button>
          <button type="button" className="btn bad" onClick={() => void handleEnd()} disabled={ending}>
            {ending ? 'Ending…' : 'End for everyone'}
          </button>
        </div>
      </Modal>
    </StandaloneShell>
  )
}
