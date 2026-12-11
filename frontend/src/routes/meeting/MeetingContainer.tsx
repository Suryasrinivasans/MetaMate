import { useEffect, useMemo, useRef, useState } from 'react'
import {
  RoomAudioRenderer,
  VideoTrack,
  useAudioPlayback,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useSpeakingParticipants,
  useTracks,
} from '@livekit/components-react'
import { ConnectionState as LkConnection, Track, type Participant } from 'livekit-client'
import { Undo2 } from 'lucide-react'
import type { DemoLobby, HandoffBundle, ParticipantRole } from '@metamate/shared'
import { LiveMeetingPage } from '@/meeting/LiveMeetingPage'
import { HandoffBrief } from '@/meeting/components/HandoffBrief'
import type { AiState, Caption, ConnectionState, EscalationState, MeetingParticipant, TalkState } from '@/meeting/types'
import type { TranscriptLine } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { Toast } from '@/common/components/Toast'
import { useMeetingEvents } from '@/hooks/useMeetingEvents'
import { askQuestion, getTranscript, requestHuman, resolveEscalation, sendTeammateMessage } from '@/services/demoSessionApi'
import { categoryPhrase, errorText, roleLabel, toTranscriptLine } from '@/routes/adapters'
import { toBrief } from './brief'
import { isAgentParticipant, participantRole } from './participantRoles'

interface MeetingContainerProps {
  lobby: DemoLobby
  role: ParticipantRole
  joinKey: string
  handoff: HandoffBundle | null
  /** Errors from the page (start failure, connection error, media device problems). */
  notice: string | null
  onDismissNotice: () => void
  onLeave: () => void
  onReconnect: () => void
}

function useElapsed(startedAt: string | null): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  if (!startedAt) return '0:00'
  const s = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const nameOf = (p: Participant, fallback: string) => p.name || fallback

/**
 * The delivered LiveMeetingPage, driven by the real call. Must be rendered inside <LiveKitRoom>.
 * Every state comes from LiveKit (participants, tracks, speaking, connection) or from backend events
 * (useMeetingEvents); nothing is timed or simulated.
 */
export function MeetingContainer(props: MeetingContainerProps) {
  const { lobby, role, joinKey } = props
  const isProspect = role === 'PROSPECT'
  const lkConnection = useConnectionState()
  const participants = useParticipants()
  const speaking = useSpeakingParticipants()
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant()
  const { canPlayAudio, startAudio } = useAudioPlayback()
  const ev = useMeetingEvents(lobby.sessionId, joinKey, lobby.status)
  const elapsed = useElapsed(lobby.startedAt)

  const screens = useTracks([Track.Source.ScreenShare], { onlySubscribed: true }).filter((ref) => isAgentParticipant(ref.participant))
  const screen = screens[0]
  const agent = participants.find(isAgentParticipant)
  const humans = participants.filter((p) => participantRole(p) === 'HUMAN')
  const guests = participants.filter((p) => participantRole(p) === 'PROSPECT')
  const isSpeaking = (p: Participant | undefined) => !!p && speaking.some((s) => s.identity === p.identity)

  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [talk, setTalk] = useState<TalkState>('idle')
  const [captionsOn, setCaptionsOn] = useState(true)
  const [transcriptOpen, setTranscriptOpen] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [dismissedUnavailable, setDismissedUnavailable] = useState<string | null>(null)
  const [handingBack, setHandingBack] = useState(false)
  const micBeforeTalk = useRef(false)

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  // ---------- Escalation: real statuses only ----------
  const active = ev.escalation
  const humanInRoom = humans.length > 0
  const escalation: EscalationState = useMemo(() => {
    if (!active) {
      if (ev.resuming && ev.handedBackBy)
        return { status: 'handed-back', teammate: { id: ev.handedBackBy.id, name: ev.handedBackBy.name, role: roleLabel(ev.handedBackBy.role) }, recap: 'MetaMate is picking up where you left off.' }
      return { status: 'none' }
    }
    const topic = categoryPhrase(active.escalation.category)
    const assignee = active.assignee
    const humanP = humans[0]
    const teammate = assignee
      ? { id: assignee.id, name: assignee.name, role: roleLabel(assignee.role) }
      : humanP
        ? { id: humanP.identity, name: nameOf(humanP, 'Support'), role: 'MetaMate Support' }
        : null
    if (active.escalation.status === 'UNAVAILABLE') {
      return dismissedUnavailable === active.escalation.id ? { status: 'none' } : { status: 'unavailable', topic }
    }
    if (teammate && (humanInRoom || active.escalation.status === 'ACCEPTED')) return { status: 'joined', topic, teammate }
    if (teammate && active.escalation.status === 'ASSIGNED') return { status: 'assigned', topic, teammate }
    return { status: 'requested', topic, step: active.escalation.status === 'ASSIGNED' ? 1 : 0 }
  }, [active, ev.resuming, ev.handedBackBy, humans, humanInRoom, dismissedUnavailable])

  const withHuman = escalation.status === 'joined'
  const agentSpeaking = isSpeaking(agent) || ev.agentStatus === 'SPEAKING'
  const aiState: AiState = withHuman ? 'silent' : ev.agentStatus === 'THINKING' || asking ? 'thinking' : agentSpeaking ? 'speaking' : 'listening'

  const connection: ConnectionState =
    lkConnection === LkConnection.Connected
      ? 'connected'
      : lkConnection === LkConnection.Reconnecting || lkConnection === LkConnection.SignalReconnecting
        ? 'reconnecting'
        : lkConnection === LkConnection.Connecting
          ? 'connecting'
          : 'failed'

  // ---------- Transcript and captions ----------
  const transcript: TranscriptLine[] = useMemo(() => ev.messages.filter((m) => m.speaker !== 'SYSTEM').map(toTranscriptLine), [ev.messages])
  const last = transcript[transcript.length - 1]
  const caption: Caption | null = last ? { speaker: last.speaker, name: last.name, text: last.text } : null
  const liveLine: TranscriptLine | null = aiState === 'thinking' ? { id: 'live', speaker: 'ai', name: 'MetaMate', text: 'Thinking…', at: new Date().toISOString() } : null

  // ---------- People ----------
  const self: MeetingParticipant = {
    id: localParticipant.identity,
    name: isProspect ? lobby.prospect.name : nameOf(localParticipant, 'You'),
    subtitle: isProspect ? (lobby.prospect.company ?? 'Guest') : 'MetaMate Support',
    kind: isProspect ? 'client' : 'teammate',
    micOn: isMicrophoneEnabled,
    speaking: isSpeaking(localParticipant),
  }
  // The other person: for the prospect, the Support teammate in the call; for Support, the prospect.
  const otherP = isProspect ? humans[0] : guests[0]
  const other: MeetingParticipant | null = otherP
    ? {
        id: otherP.identity,
        name: nameOf(otherP, isProspect ? 'Support' : lobby.prospect.name),
        subtitle: isProspect ? 'MetaMate Support' : (lobby.prospect.company ?? 'Guest'),
        kind: isProspect ? 'teammate' : 'client',
        micOn: otherP.isMicrophoneEnabled,
        speaking: isSpeaking(otherP),
      }
    : null
  const onCallNames = lobby.standby ? [lobby.standby.name] : []

  // ---------- Actions (real API and LiveKit calls) ----------
  async function ask(text: string) {
    const q = text.trim()
    if (!q || asking) return
    setNote(null)
    setAsking(true)
    try {
      if (isProspect) await askQuestion(lobby.sessionId, joinKey, q)
      else await sendTeammateMessage(lobby.sessionId, joinKey, q)
      setQuestion('')
      // The reply also arrives as a live event; backfill in case a data message was missed.
      getTranscript(lobby.sessionId, joinKey).then(ev.mergeTranscript).catch(() => undefined)
    } catch (error) {
      setNote(errorText(error, 'That message could not be sent.'))
    } finally {
      setAsking(false)
    }
  }

  async function raiseHand() {
    if (!isProspect) return
    setNote(null)
    try {
      await requestHuman(lobby.sessionId, joinKey, 'I’d like to talk to a person from the team.')
    } catch (error) {
      setNote(errorText(error, 'Could not reach the team right now.'))
    }
  }

  const escalationId = active?.escalation.id ?? props.handoff?.escalation.id ?? null
  async function handBack() {
    if (!escalationId || handingBack) return
    setHandingBack(true)
    setNote(null)
    try {
      await resolveEscalation(escalationId, joinKey)
    } catch (error) {
      setNote(errorText(error, 'Could not hand back to MetaMate.'))
    } finally {
      setHandingBack(false)
    }
  }

  const setMic = (on: boolean) => void localParticipant.setMicrophoneEnabled(on).catch(() => setNote('Your microphone could not be turned on. You can still type your questions.'))
  // Hold-to-talk = a momentary unmute; MetaMate listens to the microphone.
  function talkStart() {
    micBeforeTalk.current = isMicrophoneEnabled
    setTalk('holding')
    if (!isMicrophoneEnabled) setMic(true)
  }
  function talkStop() {
    setTalk('idle')
    if (!micBeforeTalk.current) setMic(false)
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void document.documentElement.requestFullscreen().catch(() => setFullscreen((v) => !v))
  }

  const toast = props.notice ?? note ?? ev.audioFailed

  const page = (
    <LiveMeetingPage
      productName={lobby.product.name}
      productUrl={(ev.browser.url ?? lobby.product.url).replace(/^https?:\/\//, '')}
      company={lobby.prospect.company ?? lobby.prospect.name}
      elapsed={elapsed}
      connection={connection}
      onReconnect={props.onReconnect}
      audioBlocked={!canPlayAudio}
      onEnableAudio={() => void startAudio()}
      ended={false}
      onContinue={() => undefined}
      screenVideo={screen ? <VideoTrack trackRef={screen} aria-label="Live product screen shared by MetaMate" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} /> : undefined}
      screenState={screen ? 'live' : 'loading'}
      aiState={aiState}
      talk={talk}
      listeningText={null}
      caption={caption}
      transcript={transcript}
      liveLine={liveLine}
      client={self}
      teammate={other}
      onCallNames={onCallNames}
      escalation={escalation}
      suggestions={isProspect && !withHuman ? lobby.suggestions : []}
      question={question}
      onQuestionChange={setQuestion}
      onAsk={(text) => void ask(text)}
      micOn={isMicrophoneEnabled}
      cameraOn={isCameraEnabled}
      captionsOn={captionsOn}
      transcriptOpen={transcriptOpen}
      fullscreen={fullscreen}
      onToggleMic={() => setMic(!isMicrophoneEnabled)}
      onToggleCamera={() => void localParticipant.setCameraEnabled(!isCameraEnabled).catch(() => setNote('Your camera could not be turned on.'))}
      onToggleCaptions={() => setCaptionsOn((v) => !v)}
      onToggleTranscript={() => setTranscriptOpen((v) => !v)}
      onToggleFullscreen={toggleFullscreen}
      onRaiseHand={() => void raiseHand()}
      onLeave={props.onLeave}
      onTalkStart={talkStart}
      onTalkEnd={talkStop}
      onTalkLock={() => setTalk('locked')}
      onTalkSend={talkStop}
      onTalkCancel={talkStop}
      onEmailMe={() => setNote('Email answers aren’t set up yet. Your question is saved for the team, who will follow up.')}
      onBookFollowUp={() => setNote('You can pick a follow-up time when the demo ends.')}
      onContinueWithAi={() => setDismissedUnavailable(active?.escalation.id ?? null)}
    />
  )

  return (
    <>
      {page}
      {!isProspect && props.handoff && (
        <section style={{ maxWidth: 1440, margin: '0 auto', padding: '0 var(--mm-space-6) var(--mm-space-6)', display: 'grid', gap: 'var(--mm-space-3)' }} aria-label="Support handoff">
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button icon={<Undo2 size={16} />} loading={handingBack} disabled={!escalationId || escalation.status === 'none' || escalation.status === 'handed-back'} onClick={() => void handBack()}>
              Hand back to MetaMate
            </Button>
          </div>
          <HandoffBrief brief={toBrief(props.handoff)} state="joined" onAccept={() => undefined} onSnooze={() => undefined} onDecline={() => undefined} />
        </section>
      )}
      <div onClick={() => (props.notice ? props.onDismissNotice() : setNote(null))} style={{ cursor: toast ? 'pointer' : undefined }}>
        <Toast message={toast} tone={props.notice ? 'error' : 'info'} />
      </div>
      <RoomAudioRenderer />
    </>
  )
}
