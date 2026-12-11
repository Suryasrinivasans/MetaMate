import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { LiveKitRoom } from '@livekit/components-react'
import { CircleCheck, Video } from 'lucide-react'
import { DisconnectReason, MediaDeviceFailure } from 'livekit-client'
import { isTerminalSessionStatus, type DemoLobby, type HandoffBundle, type LiveKitConnection, type ParticipantRole } from '@metamate/shared'
import { ProspectLobbyPage, type DeviceState, type LobbyStatus } from '@/meeting/ProspectLobbyPage'
import { HandoffBrief } from '@/meeting/components/HandoffBrief'
import { Logo } from '@/common/components/Logo'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Toast } from '@/common/components/Toast'
import { EmptyState } from '@/common/components/EmptyState'
import { MeetingContainer } from '@/routes/meeting/MeetingContainer'
import { CloseScreenContainer } from '@/routes/meeting/CloseScreenContainer'
import { toBrief } from '@/routes/meeting/brief'
import { roleLabel } from '@/routes/adapters'
import { forgetJoinKey, loadJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { endDemoSession, getFollowUpOptions, getHandoff, getLobby, joinDemoSession, startDemoSession } from '@/services/demoSessionApi'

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
  const [camera, setCamera] = useState<DeviceState>('off')
  const [mic, setMic] = useState<DeviceState>('on')
  const [followUp, setFollowUp] = useState<{ slots: string[]; loading: boolean }>({ slots: [], loading: true })
  const [reloadKey, setReloadKey] = useState(0)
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
  }, [id, joinKey, refreshLobby, reloadKey])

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

  // Real free follow-up times, fetched once while the demo is live (the API offers none after it ends).
  const followUpFetched = useRef(false)
  useEffect(() => {
    if (phase.kind !== 'in-room' || phase.role !== 'PROSPECT' || !joinKey || followUpFetched.current) return
    followUpFetched.current = true
    getFollowUpOptions(id, joinKey)
      .then((o) => setFollowUp({ slots: o.available && !o.booked ? o.slots : [], loading: false }))
      .catch(() => setFollowUp({ slots: [], loading: false }))
  }, [phase, id, joinKey])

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

  // ---------- Render (delivered UI) ----------

  const errorState = loadError && loadError.code !== 'INVALID_JOIN_KEY' && loadError.code !== 'AUTH_REQUIRED' && loadError.code !== 'FORBIDDEN' ? loadErrorText(loadError).text : null
  const lobbyStatus: LobbyStatus = !lobby
    ? 'ready'
    : lobby.status === 'FAILED'
      ? 'cancelled'
      : isTerminalSessionStatus(lobby.status)
        ? 'ended'
        : lobby.scheduledFor && Date.parse(lobby.scheduledFor) - Date.now() > 10 * 60 * 1000
          ? 'early'
          : 'ready'
  const toast = phase.kind === 'left' ? 'You left the call. The demo is still running; rejoin any time.' : phase.kind === 'disconnected' ? phase.message : actionError

  if (!joinKey || !lobby || (phase.kind === 'lobby' && lobby.role === 'PROSPECT') || phase.kind === 'joining' || phase.kind === 'left' || phase.kind === 'disconnected') {
    if (lobby?.role === 'HUMAN' && phase.kind !== 'ended') {
      // Invited Support teammate: the delivered brief, then "Join call" joins the same room.
      return (
        <div className="mm-lobby-page">
          <header className="mm-lobby-top"><Logo /></header>
          <main className="mm-lobby" id="mm-main" style={{ display: 'block' }}>
            {handoff ? (
              <HandoffBrief brief={toBrief(handoff)} state="pending" onAccept={() => void join()} accepting={phase.kind === 'joining'} onSnooze={() => navigate('/support')} onDecline={() => navigate('/support')} />
            ) : (
              <EmptyState icon={<Video size={24} />} title={`Join the ${lobby.product.name} demo`} body={handoffError ?? 'Loading the handoff brief…'} action={<Button onClick={() => void join()} loading={phase.kind === 'joining'}>Join call</Button>} />
            )}
          </main>
          <Toast message={toast} tone={phase.kind === 'left' ? 'info' : 'error'} />
        </div>
      )
    }
    return (
      <>
        <ProspectLobbyPage
          loading={!!joinKey && !lobby && !loadError}
          error={errorState}
          onRetry={() => {
            setLoadError(null)
            setReloadKey((k) => k + 1)
          }}
          demo={
            !joinKey || !lobby
              ? null
              : {
                  productName: lobby.product.name,
                  startsAt: lobby.scheduledFor ?? lobby.startedAt ?? new Date().toISOString(),
                  durationMin: 30,
                  clientName: lobby.prospect.name,
                  company: lobby.prospect.company ?? '',
                  onCallNames: lobby.standby ? [lobby.standby.name] : [],
                  onCallRoles: lobby.standby ? [roleLabel(lobby.standby.role)] : [],
                }
          }
          status={lobbyStatus}
          startsInLabel={lobby?.scheduledFor ? new Date(Date.parse(lobby.scheduledFor) - 10 * 60 * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : undefined}
          camera={camera}
          mic={mic}
          onToggleCamera={() => setCamera((c) => (c === 'on' ? 'off' : c === 'off' ? 'on' : c))}
          onToggleMic={() => setMic((m) => (m === 'on' ? 'off' : m === 'off' ? 'on' : m))}
          onJoin={() => void join()}
          joining={phase.kind === 'joining'}
        />
        <Toast message={toast} tone={phase.kind === 'left' ? 'info' : 'error'} />
      </>
    )
  }

  if (phase.kind === 'ended') {
    if (lobby.role === 'HUMAN') {
      return (
        <div className="mm-lobby-page">
          <header className="mm-lobby-top"><Logo /></header>
          <main className="mm-lobby" id="mm-main">
            <EmptyState icon={<CircleCheck size={24} />} title="The demo has ended" body="Thanks for stepping in. The call report is in your dashboard." action={<Button onClick={() => navigate('/support')}>Go to dashboard</Button>} />
          </main>
        </div>
      )
    }
    return (
      <CloseScreenContainer
        sessionId={id}
        joinKey={joinKey}
        clientName={lobby.prospect.name}
        productName={lobby.product.name}
        failed={lobby.status === 'FAILED'}
        slots={followUp.slots}
        slotsLoading={followUp.loading && followUpFetched.current}
      />
    )
  }

  if (phase.kind !== 'in-room') return null

  return (
    <>
      <LiveKitRoom
        serverUrl={phase.connection.serverUrl}
        token={phase.connection.participantToken}
        connect
        audio={mic === 'on'}
        video={camera === 'on'}
        onDisconnected={handleDisconnected}
        onError={(error) => setActionError(error.message || 'Call connection error.')}
        onMediaDeviceFailure={(failure, kind) => {
          setMediaWarning(mediaFailureMessage(failure, kind))
          if (failure === MediaDeviceFailure.PermissionDenied) {
            if (kind === 'audioinput') setMic('blocked')
            if (kind === 'videoinput') setCamera('blocked')
          }
        }}
      >
        <MeetingContainer
          lobby={lobby}
          role={phase.role}
          joinKey={joinKey}
          handoff={handoff}
          notice={actionError ?? mediaWarning}
          onDismissNotice={() => {
            setActionError(null)
            setMediaWarning(null)
          }}
          onLeave={() => (phase.role === 'PROSPECT' ? setConfirmLeave(true) : handleLeave())}
          onReconnect={() => void join()}
        />
      </LiveKitRoom>
      <Modal
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="Leave the demo?"
        description="Leaving keeps the demo open so you can rejoin. Ending closes it for everyone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmLeave(false)} disabled={ending}>Stay</Button>
            <Button variant="secondary" onClick={handleLeave} disabled={ending}>Just leave</Button>
            <Button variant="danger" onClick={() => void handleEnd()} loading={ending}>End for everyone</Button>
          </>
        }
      >
        {null}
      </Modal>
    </>
  )
}
