import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  RoomAudioRenderer,
  StartAudio,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useSpeakingParticipants,
} from '@livekit/components-react'
import { ConnectionState, type Participant } from 'livekit-client'
import { ArrowUp, Clock, Hand, Mic, MicOff, PanelRight, PhoneOff, Undo2, UserRound, Video, VideoOff } from 'lucide-react'
import type { DemoLobby, HandoffBundle, ParticipantRole, SessionStatus } from '@metamate/shared'
import { Avatar, GlassOrb } from '@/components/mm/Orb'
import { useMeetingEvents } from '@/hooks/useMeetingEvents'
import { askQuestion, getTranscript, requestHuman, resolveEscalation, sendTeammateMessage } from '@/services/demoSessionApi'
import EscalationOverlay, { roleName } from './EscalationOverlay'
import HandoffBrief from './HandoffBrief'
import ProductScreen from './ProductScreen'
import { isAgentParticipant, participantRole } from './participantRoles'

interface LiveMeetingProps {
  lobby: DemoLobby
  role: ParticipantRole
  joinKey: string
  status: SessionStatus
  handoff: HandoffBundle | null
  error: string | null
  mediaWarning: string | null
  onDismissMediaWarning: () => void
  onLeave: () => void
}

const TALK_TO_HUMAN = 'Talk to a human'

function useElapsed(startedAt: string | null): string | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!startedAt) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [startedAt])
  if (!startedAt) return null
  const s = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const displayName = (p: Participant) => p.name || (participantRole(p) === 'AGENT' ? 'MetaMate' : 'Participant')

/** Everything inside the connected LiveKit room. Must be rendered inside <LiveKitRoom>. */
export default function LiveMeeting(props: LiveMeetingProps) {
  const { lobby, role, joinKey } = props
  const isProspect = role === 'PROSPECT'
  const connection = useConnectionState()
  const participants = useParticipants()
  const speaking = useSpeakingParticipants()
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant()
  const ev = useMeetingEvents(lobby.sessionId, joinKey, props.status)
  const elapsed = useElapsed(lobby.startedAt)

  const agent = participants.find(isAgentParticipant)
  const humans = participants.filter((p) => participantRole(p) === 'HUMAN')
  const guests = participants.filter((p) => participantRole(p) === 'PROSPECT')
  const isSpeaking = (p: Participant) => speaking.some((s) => s.identity === p.identity)
  const agentSpeaking = (agent ? isSpeaking(agent) : false) || ev.agentStatus === 'SPEAKING'

  const humanInRoom = humans.length > 0
  const active = ev.escalation
  const unavailable = active?.escalation.status === 'UNAVAILABLE'
  const escalating = !!active && !unavailable && !humanInRoom
  const withHuman = humanInRoom && !!active && !unavailable
  const [hideUnavailable, setHideUnavailable] = useState<string | null>(null)

  const [showSide, setShowSide] = useState(true)
  const [draft, setDraft] = useState('')
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [holding, setHolding] = useState(false)
  const micBeforeHold = useRef(false)
  const transcriptEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ block: 'nearest' })
  }, [ev.messages.length, asking])

  // ---------- Actions (all real API calls) ----------

  async function ask(text: string) {
    const question = text.trim()
    if (!question || asking) return
    setNote(null)
    if (isProspect && question === TALK_TO_HUMAN) return void callHuman(question)
    setAsking(true)
    try {
      if (isProspect) await askQuestion(lobby.sessionId, joinKey, question)
      else await sendTeammateMessage(lobby.sessionId, joinKey, question)
      setDraft('')
      // The reply also arrives as a live event; backfill in case a data message was missed.
      getTranscript(lobby.sessionId, joinKey).then((all) => ev.mergeTranscript(all)).catch(() => undefined)
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'That message could not be sent.')
    } finally {
      setAsking(false)
    }
  }

  async function callHuman(question = 'I’d like to talk to a person from the team.') {
    if (active && !unavailable) return
    setNote(null)
    try {
      await requestHuman(lobby.sessionId, joinKey, question)
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not reach the team right now.')
    }
  }

  const escalationId = active?.escalation.id ?? props.handoff?.escalation.id ?? null
  const [handingBack, setHandingBack] = useState(false)
  async function handBack() {
    if (!escalationId || handingBack) return
    setHandingBack(true)
    setNote(null)
    try {
      await resolveEscalation(escalationId, joinKey)
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not hand back to MetaMate.')
    } finally {
      setHandingBack(false)
    }
  }

  // Hold-to-talk: a momentary unmute (the default open mic stays as chosen).
  async function startHold() {
    if (holding) return
    micBeforeHold.current = isMicrophoneEnabled
    setHolding(true)
    if (!isMicrophoneEnabled) await localParticipant.setMicrophoneEnabled(true).catch(() => undefined)
  }
  async function endHold() {
    if (!holding) return
    setHolding(false)
    if (!micBeforeHold.current) await localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
  }
  const holdRef = useRef({ startHold, endHold })
  holdRef.current = { startHold, endHold }
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName))
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || typing(e.target)) return
      e.preventDefault()
      void holdRef.current.startHold()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target)) return
      void holdRef.current.endHold()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // ---------- Derived display ----------

  const last = ev.messages[ev.messages.length - 1]
  const caption = holding
    ? { who: 'You', cls: 'y', text: 'Listening…' }
    : last
      ? { who: last.speaker === 'AGENT' ? 'MetaMate' : (last.speakerName ?? 'MetaMate'), cls: last.speaker === 'HUMAN' ? 'h' : last.speaker === 'PROSPECT' ? 'y' : '', text: last.text }
      : null

  const agentState = ev.resuming
    ? 'Picking up where you left off'
    : withHuman
      ? 'Listening quietly'
      : ev.agentStatus === 'THINKING' || asking
        ? 'Thinking…'
        : agentSpeaking
          ? 'Speaking'
          : agent
            ? 'Listening'
            : 'Not in the call yet'

  const browserLabel = ev.browser.description ?? (ev.browser.url ? ev.browser.url.replace(/^https?:\/\//, '') : lobby.product.url.replace(/^https?:\/\//, ''))
  const suggestions = lobby.suggestions.length > 0 ? lobby.suggestions : [TALK_TO_HUMAN]
  const firstHuman = humans[0]

  return (
    <div className="lv">
      <div className="lvmain">
        <div className="mbar">
          <span className="mtitle">{lobby.product.name} demo</span>
          {withHuman && firstHuman ? (
            <span className="mchip h">
              <Avatar name={displayName(firstHuman)} size={22} /> With {displayName(firstHuman)}
            </span>
          ) : (
            <span className="mchip">
              <GlassOrb size={22} speaking={agentSpeaking} /> {escalating ? 'Finding a teammate' : 'MetaMate presenting'}
            </span>
          )}
          <span style={{ flex: 1 }} />
          {connection === ConnectionState.Reconnecting && <span className="pill warn">Reconnecting…</span>}
          {elapsed && (
            <span className="mstat">
              <Clock size={14} className="ic" aria-hidden="true" /> {elapsed}
            </span>
          )}
          <span className="mppl" aria-label={`${participants.length} in the call`}>
            {participants.slice(0, 4).map((p) => (isAgentParticipant(p) ? <GlassOrb key={p.identity} size={24} /> : <Avatar key={p.identity} name={displayName(p)} size={24} />))}
            <b>{participants.length}</b>
          </span>
        </div>

        {(props.error || props.mediaWarning || note) && (
          <div className="lbanner" role="alert">
            <span className="lbic">!</span>
            <span className="lbt" style={{ flex: 1 }}>
              {props.error ?? note ?? props.mediaWarning}
            </span>
            {!props.error && (
              <button type="button" className="ltbtn sm" onClick={() => (note ? setNote(null) : props.onDismissMediaWarning())}>
                Dismiss
              </button>
            )}
          </div>
        )}
        {unavailable && hideUnavailable !== active?.escalation.id && (
          <div className="lbanner" role="status">
            <span className="lbic">
              <UserRound size={16} />
            </span>
            <span className="lbt" style={{ flex: 1 }}>
              Nobody from the team is free right now. Your question was recorded and someone will follow up; MetaMate carries on with the demo.
            </span>
            <button type="button" className="ltbtn sm" onClick={() => setHideUnavailable(active?.escalation.id ?? null)}>
              OK
            </button>
          </div>
        )}
        {withHuman && firstHuman && (
          <div className="lbanner on" role="status">
            <span className="lbic">
              <UserRound size={16} />
            </span>
            <span className="lbt" style={{ flex: 1 }}>
              {role === 'HUMAN' ? 'You have the floor. MetaMate is listening quietly.' : `${displayName(firstHuman)} joined. MetaMate is listening quietly.`}
              <span className="fine mut" style={{ display: 'block', fontWeight: 400 }}>
                {role === 'HUMAN' ? 'Hand back when you’re done, or say “MetaMate, continue”.' : 'MetaMate takes over again when the teammate hands back.'}
              </span>
            </span>
            {role === 'HUMAN' && (
              <button type="button" className="dkbtn2 sm" onClick={() => void handBack()} disabled={handingBack || !escalationId}>
                <Undo2 size={14} /> {handingBack ? 'Handing back…' : 'Hand back to MetaMate'}
              </button>
            )}
          </div>
        )}
        {ev.resuming && (
          <div className="lbanner" role="status">
            <span className="lbic">
              <GlassOrb size={20} speaking />
            </span>
            <span className="lbt">MetaMate is picking up where you left off.</span>
          </div>
        )}

        <div className="stage">
          <div className="stagebar">
            <span className="sdots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="url" title={ev.browser.url ?? lobby.product.url}>
              {browserLabel}
            </span>
            <span style={{ flex: 1 }} />
            <span className="drv">
              <span className="rec" aria-hidden="true" /> {withHuman ? 'MetaMate paused' : 'MetaMate driving'}
            </span>
          </div>
          <div className="mm-stagebody">
            <ProductScreen agentSpeaking={agentSpeaking} />
            {escalating && active && <EscalationOverlay escalation={active.escalation} assignee={active.assignee} humanJoined={humanInRoom} />}
          </div>
          {caption && (
            <div className={'cap-bar' + (holding ? ' listen' : '')} aria-live="polite">
              {holding ? (
                <span className="wave" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <GlassOrb size={28} speaking={agentSpeaking} />
              )}
              <div style={{ minWidth: 0 }}>
                <div className={'who ' + caption.cls}>{caption.who}</div>
                <div className="mm-caption">{caption.text}</div>
              </div>
            </div>
          )}
        </div>

        <div className="pstrip" aria-label="People in the call">
          <div className={'ptile' + (agentSpeaking && !withHuman ? ' spk' : withHuman ? ' lis' : '')}>
            <GlassOrb size={44} speaking={agentSpeaking} />
            <div className="pname">
              <div className="t17s">MetaMate</div>
              <div className="fine">AI guide · {agent ? agentState : 'joining…'}</div>
            </div>
            <span className="pst">{agentSpeaking && !withHuman ? 'Speaking' : withHuman ? 'Listening' : ''}</span>
          </div>
          {[...guests, ...humans].map((p) => {
            const self = p.identity === localParticipant.identity
            const pr = participantRole(p)
            return (
              <div key={p.identity} className={'ptile' + (isSpeaking(p) ? ' spk' : '')}>
                <Avatar name={displayName(p)} size={44} speaking={isSpeaking(p)} />
                <div className="pname">
                  <div className="t17s">
                    {displayName(p)}
                    {self ? ' (you)' : ''}
                  </div>
                  <div className="fine">{pr === 'HUMAN' ? 'MetaMate team' : lobby.prospect.company || 'Guest'}</div>
                </div>
                <span className={'pst' + (p.isMicrophoneEnabled ? '' : ' off')}>{isSpeaking(p) ? 'Speaking' : p.isMicrophoneEnabled ? '' : 'Muted'}</span>
              </div>
            )
          })}
          {!humanInRoom && (
            <div className="ptile empty">
              <Avatar name={lobby.standby?.name ?? '?'} size={44} />
              <div className="pname">
                <div className="t17s">{lobby.standby ? lobby.standby.name : 'A teammate'}</div>
                <div className="fine">{escalating ? 'On the way' : 'On standby if you need a person'}</div>
              </div>
            </div>
          )}
        </div>

        <div className="dock" role="toolbar" aria-label="Call controls">
          <button
            type="button"
            className={'cbtn' + (isMicrophoneEnabled ? '' : ' off')}
            aria-pressed={!isMicrophoneEnabled}
            aria-label={isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
            onClick={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled).catch(() => undefined)}
          >
            {isMicrophoneEnabled ? <Mic size={18} className="ic" /> : <MicOff size={18} className="ic" />}
          </button>
          <button
            type="button"
            className={'cbtn' + (isCameraEnabled ? '' : ' off')}
            aria-pressed={!isCameraEnabled}
            aria-label={isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            onClick={() => void localParticipant.setCameraEnabled(!isCameraEnabled).catch(() => undefined)}
          >
            {isCameraEnabled ? <Video size={18} className="ic" /> : <VideoOff size={18} className="ic" />}
          </button>
          <button type="button" className={'cbtn' + (showSide ? ' act' : '')} aria-pressed={showSide} aria-label="Show transcript" onClick={() => setShowSide((v) => !v)}>
            <PanelRight size={18} className="ic" />
          </button>
          {isProspect && (
            <button
              type="button"
              className="cbtn"
              aria-label="Ask for a person from the team"
              title="Ask for a person"
              disabled={!!active && !unavailable}
              onClick={() => void callHuman()}
            >
              <Hand size={18} className="ic" />
            </button>
          )}
          <span className="dsep" aria-hidden="true" />
          <button
            type="button"
            className={'talk' + (holding ? ' on' : '')}
            onPointerDown={() => void startHold()}
            onPointerUp={() => void endHold()}
            onPointerLeave={() => void endHold()}
            onPointerCancel={() => void endHold()}
            aria-label="Hold to talk"
          >
            {holding ? <span className="tdot" aria-hidden="true" /> : <Mic size={16} />} {holding ? 'Listening…' : 'Hold to talk'}
          </button>
          <span className="kbd">
            or hold <b>Space</b>
          </span>
          <span style={{ flex: 1 }} />
          <StartAudio label="Turn on sound" className="ltbtn sm" />
          <button type="button" className="cbtn red" aria-label={isProspect ? 'Leave or end the demo' : 'Leave the call'} onClick={props.onLeave}>
            <PhoneOff size={18} className="ic" />
          </button>
        </div>
      </div>

      {showSide && (
        <aside className="lvside" aria-label="Conversation">
          <div className="lvhead">
            <GlassOrb size={40} speaking={agentSpeaking} />
            <div style={{ minWidth: 0 }}>
              <div className="t17s" style={{ fontSize: 15 }}>
                MetaMate
              </div>
              <div className="fine mut">
                <span className={'ldot' + (holding ? ' lis' : '')} />
                {holding ? 'Listening to you' : agentState}
              </div>
            </div>
          </div>

          {role === 'HUMAN' && props.handoff && <HandoffBrief bundle={props.handoff} compact />}
          {ev.audioFailed && <p className="mm-note">{ev.audioFailed}</p>}

          <div className="lvcard trc">
            <div className="bh">Transcript</div>
            <div className="trl" aria-live="polite">
              {ev.messages.length === 0 && <p className="fine mut">The conversation will appear here as you talk.</p>}
              {ev.messages.map((m) => (
                <div key={m.id} className={'trm ' + (m.speaker === 'AGENT' ? 'ai' : m.speaker === 'HUMAN' ? 'human' : 'you')}>
                  <div className="trw">{m.speaker === 'AGENT' ? 'MetaMate' : m.speaker === 'HUMAN' ? `${m.speakerName ?? 'Teammate'} · team` : (m.speakerName ?? 'System')}</div>
                  {m.text}
                </div>
              ))}
              {(asking || ev.agentStatus === 'THINKING') && (
                <div className="trm ai live">
                  <div className="trw">MetaMate</div>
                  Thinking<span className="tcur" />
                </div>
              )}
              <div ref={transcriptEnd} />
            </div>
            {isProspect && !withHuman && (
              <div className="askchips">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="chip" disabled={asking || (s === TALK_TO_HUMAN && !!active && !unavailable)} onClick={() => void ask(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            <form
              className="askrow"
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                void ask(draft)
              }}
            >
              <label htmlFor="mm-ask" className="sr-only">
                {isProspect ? 'Type a question for MetaMate' : 'Type a message'}
              </label>
              <input
                id="mm-ask"
                className="inp"
                value={draft}
                maxLength={2000}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={isProspect ? (withHuman ? 'Type to the team…' : 'Ask MetaMate anything…') : 'Type a message…'}
                disabled={asking || (isProspect && withHuman)}
                autoComplete="off"
              />
              <button type="submit" className="btn" aria-label="Send" disabled={asking || !draft.trim() || (isProspect && withHuman)}>
                <ArrowUp size={18} />
              </button>
            </form>
            {isProspect && withHuman && <p className="fine mut">You’re talking with {displayName(humans[0]!)}; just speak.</p>}
            {role === 'HUMAN' && <p className="fine mut">Typing “MetaMate, continue” also hands back.</p>}
          </div>

          {active && !unavailable && active.assignee && !humanInRoom && (
            <p className="fine mut">
              {active.assignee.name} ({roleName(active.assignee.role)}) has been invited.
            </p>
          )}
        </aside>
      )}
      <RoomAudioRenderer />
    </div>
  )
}
