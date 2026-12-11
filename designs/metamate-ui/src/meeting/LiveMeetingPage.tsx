import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Wifi, WifiOff, Loader2, Volume2, Send, Pause, Users, Undo2, CircleCheck, RotateCw } from 'lucide-react'
import type { TranscriptLine } from '@/common/lib/types'
import { Orb } from '@/common/components/Orb'
import { Avatar } from '@/common/components/Avatar'
import { Button } from '@/common/components/Button'
import { ProductScreen } from '@/meeting/components/ProductScreen'
import type { ScreenState } from '@/meeting/components/ProductScreen'
import { Captions } from '@/meeting/components/Captions'
import { TranscriptPanel } from '@/meeting/components/TranscriptPanel'
import { ParticipantStrip } from '@/meeting/components/ParticipantStrip'
import { ControlDock } from '@/meeting/components/ControlDock'
import { EscalationOverlay } from '@/meeting/components/EscalationOverlay'
import type { AiState, Caption, ConnectionState, EscalationState, MeetingParticipant, TalkState } from '@/meeting/types'
import '@/meeting/meeting.css'

export interface LiveMeetingPageProps {
  productName: string
  productUrl: string
  company: string
  /** Pre-formatted elapsed time, e.g. "12:04". */
  elapsed: string

  connection: ConnectionState
  onReconnect: () => void
  /** Browser blocked autoplay: show "Click to enable audio". */
  audioBlocked: boolean
  onEnableAudio: () => void
  /** The demo is over: show the ended card; onContinue goes to the close screen. */
  ended: boolean
  onContinue: () => void

  /** Shared product browser (e.g. a LiveKit video track element). */
  screenVideo?: React.ReactNode
  screenState: ScreenState

  aiState: AiState
  talk: TalkState
  /** Live words while the client holds to talk (from speech recognition). */
  listeningText: string | null
  caption: Caption | null
  transcript: TranscriptLine[]
  liveLine: TranscriptLine | null

  client: MeetingParticipant
  teammate: MeetingParticipant | null
  onCallNames: string[]
  escalation: EscalationState

  suggestions: string[]
  question: string
  onQuestionChange: (v: string) => void
  onAsk: (text: string) => void

  micOn: boolean
  cameraOn: boolean
  captionsOn: boolean
  transcriptOpen: boolean
  fullscreen: boolean
  onToggleMic: () => void
  onToggleCamera: () => void
  onToggleCaptions: () => void
  onToggleTranscript: () => void
  onToggleFullscreen: () => void
  onRaiseHand: () => void
  onLeave: () => void
  onTalkStart: () => void
  onTalkEnd: () => void
  onTalkLock: () => void
  onTalkSend: () => void
  onTalkCancel: () => void

  onEmailMe: () => void
  onBookFollowUp: () => void
  onContinueWithAi: () => void
}

const HIDE_AFTER_MS = 3200

export function LiveMeetingPage(p: LiveMeetingPageProps) {
  const listening = p.talk !== 'idle'
  const teammateIn = p.escalation.status === 'joined' ? p.escalation.teammate : null
  const lead = teammateIn ? `${teammateIn.name.split(' ')[0]} joined` : p.aiState === 'silent' ? 'MetaMate listening' : 'MetaMate leading'

  /* Full screen: controls fade after inactivity (UI only; hold-to-talk never hides). */
  const [controlsVisible, setControlsVisible] = useState(true)
  const hideT = useRef<number>(0)
  const poke = useCallback(() => {
    setControlsVisible(true)
    window.clearTimeout(hideT.current)
    hideT.current = window.setTimeout(() => setControlsVisible(false), HIDE_AFTER_MS)
  }, [])
  useEffect(() => { if (p.fullscreen) poke(); else { window.clearTimeout(hideT.current); setControlsVisible(true) } return () => window.clearTimeout(hideT.current) }, [p.fullscreen, poke])
  useEffect(() => { if (listening) setControlsVisible(true) }, [listening])

  const banner = listening
    ? { tone: 'dark', icon: <Pause size={16} />, title: 'MetaMate is paused and listening to you', sub: p.talk === 'locked' ? 'Tap Send when you are done.' : 'Release to send.' }
    : p.escalation.status === 'handed-back'
      ? { tone: 'ok', icon: <Undo2 size={16} />, title: `${p.escalation.teammate.name.split(' ')[0]} handed back to MetaMate`, sub: p.escalation.recap }
      : null

  const dockProps = {
    micOn: p.micOn, cameraOn: p.cameraOn, captionsOn: p.captionsOn, transcriptOpen: p.transcriptOpen, talk: p.talk, fullscreen: p.fullscreen,
    canRaiseHand: p.escalation.status === 'none' || p.escalation.status === 'handed-back',
    onToggleMic: p.onToggleMic, onToggleCamera: p.onToggleCamera, onToggleCaptions: p.onToggleCaptions, onToggleTranscript: p.onToggleTranscript,
    onRaiseHand: p.onRaiseHand, onLeave: p.onLeave, onToggleFullscreen: p.onToggleFullscreen,
    onTalkStart: p.onTalkStart, onTalkEnd: p.onTalkEnd, onTalkLock: p.onTalkLock, onTalkSend: p.onTalkSend,
  }

  const overlays = (
    <>
      {banner && (
        <div className={`mm-mbanner mm-mbanner--${banner.tone}`} role="status" aria-live="polite">
          <span className="mm-mbanner__ic" aria-hidden>{banner.icon}</span>
          <div className="mm-grow"><b>{banner.title}</b><span>{banner.sub}</span></div>
          {p.talk === 'locked' && <><Button size="sm" variant="ghost" className="mm-on-dark" onClick={p.onTalkCancel}>Cancel</Button><Button size="sm" icon={<Send size={14} />} onClick={p.onTalkSend}>Send</Button></>}
        </div>
      )}
      {p.connection === 'reconnecting' && (
        <div className="mm-center-card" role="status"><Loader2 className="mm-spin" size={22} aria-hidden /><b>Reconnecting…</b><span className="mm-caption">Your demo is paused. Hang tight.</span></div>
      )}
      {p.connection === 'connecting' && (
        <div className="mm-center-card" role="status"><Orb size={56} label="" state="thinking" /><b>Connecting to your demo…</b><span className="mm-caption">MetaMate is opening {p.productName}.</span></div>
      )}
      {p.connection === 'failed' && (
        <div className="mm-center-card" role="alert"><WifiOff size={24} aria-hidden /><b>We lost the connection</b><span className="mm-caption">Check your internet and try again. Your place in the demo is saved.</span><Button icon={<RotateCw size={16} />} onClick={p.onReconnect}>Reconnect</Button></div>
      )}
      {p.audioBlocked && p.connection === 'connected' && (
        <div className="mm-center-card" role="alert"><Volume2 size={24} aria-hidden /><b>Your browser blocked sound</b><span className="mm-caption">Click to hear MetaMate.</span><Button icon={<Volume2 size={16} />} onClick={p.onEnableAudio}>Click to enable audio</Button></div>
      )}
      {p.connection === 'connected' && !p.audioBlocked && <EscalationOverlay escalation={p.escalation} onEmailMe={p.onEmailMe} onBookFollowUp={p.onBookFollowUp} onContinueWithAi={p.onContinueWithAi} />}
      {p.captionsOn && p.connection === 'connected' && <Captions caption={p.caption} listening={listening} listeningText={p.listeningText} />}
    </>
  )

  if (p.fullscreen) {
    return (
      <div className={`mm-fs ${controlsVisible ? 'is-ctl' : ''}`} onPointerMove={poke}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse' && !(e.target as HTMLElement).closest('button,input')) { if (controlsVisible) setControlsVisible(false); else poke() } }}>
        <ProductScreen video={p.screenVideo} state={p.screenState} productUrl={p.productUrl} driver="MetaMate is driving" fullscreen>{overlays}</ProductScreen>
        <div className={`mm-fs__status ${controlsVisible ? '' : 'is-hidden'}`}><Orb size={28} label="" state={p.aiState === 'speaking' ? 'speaking' : 'idle'} /><div><b>{lead}</b><span>{p.elapsed} · {p.productName}</span></div></div>
        <ControlDock {...dockProps} variant="floating" hidden={!controlsVisible} />
        {p.transcriptOpen && <div className="mm-fs__transcript"><TranscriptPanel lines={p.transcript} live={p.liveLine} variant="dark" onClose={p.onToggleTranscript} maxHeight="100%" /></div>}
        {p.ended && <EndedCard onContinue={p.onContinue} />}
      </div>
    )
  }

  return (
    <div className="mm-live">
      <div className="mm-live__main">
        <header className="mm-mbar">
          <div className="mm-grow"><h1 className="mm-mbar__title mm-truncate">{p.productName} demo</h1><span className="mm-fine mm-truncate">with {p.company}</span></div>
          <span className={`mm-mchip ${teammateIn ? 'is-human' : ''}`}>{teammateIn ? <Avatar name={teammateIn.name} size={18} /> : <Orb size={18} label="" />}{lead}</span>
          <span className="mm-mstat"><Clock size={15} aria-hidden /><span className="mm-sr-only">Elapsed</span>{p.elapsed}</span>
          <span className={`mm-mstat ${p.connection === 'connected' ? 'is-ok' : 'is-warn'}`}>{p.connection === 'connected' ? <Wifi size={15} aria-hidden /> : <WifiOff size={15} aria-hidden />}{p.connection === 'connected' ? 'Good' : p.connection === 'failed' ? 'Offline' : 'Connecting'}</span>
        </header>
        <ProductScreen video={p.screenVideo} state={p.connection === 'connecting' ? 'loading' : p.screenState} productUrl={p.productUrl}
          driver={teammateIn ? `${teammateIn.name.split(' ')[0]} is answering` : 'MetaMate is driving'}>{overlays}</ProductScreen>
        <ParticipantStrip aiState={p.aiState} talk={p.talk} client={p.client} teammate={p.teammate} escalation={p.escalation} onCallNames={p.onCallNames} />
        <ControlDock {...dockProps} />
      </div>
      <aside className={`mm-live__side ${p.transcriptOpen ? 'is-open' : ''}`} aria-label="MetaMate live panel">
        <div className="mm-side-card mm-row">
          <Orb size={34} label="" state={p.aiState === 'speaking' ? 'speaking' : listening ? 'listening' : 'idle'} />
          <div className="mm-grow"><b>MetaMate Live</b><span className="mm-fine mm-row" style={{ gap: 6 }}><span className={`mm-dot ${listening ? 'is-accent' : 'is-ok'}`} aria-hidden />{listening ? 'Listening to you' : p.aiState === 'speaking' ? 'Speaking' : p.aiState === 'silent' ? 'Quiet while your specialist talks' : 'Ready'}</span></div>
        </div>
        <div className="mm-side-card mm-side-card--grow"><TranscriptPanel lines={p.transcript} live={p.liveLine} maxHeight="100%" /></div>
        <div className="mm-side-card">
          <h3 className="mm-transcript__title">Try asking</h3>
          <div className="mm-chips">{p.suggestions.map((s) => <button key={s} type="button" className="mm-chip" onClick={() => p.onAsk(s)} disabled={p.connection !== 'connected'}>{s}</button>)}</div>
          <form className="mm-ask" onSubmit={(e) => { e.preventDefault(); if (p.question.trim()) p.onAsk(p.question) }}>
            <label className="mm-sr-only" htmlFor="mm-ask-input">Type a question</label>
            <input id="mm-ask-input" className="mm-input" value={p.question} onChange={(e) => p.onQuestionChange(e.target.value)} placeholder={teammateIn ? `Message ${teammateIn.name.split(' ')[0]}…` : 'Or type a question…'} disabled={p.connection !== 'connected'} />
            <button className="mm-iconbtn mm-ask__send" type="submit" aria-label="Send question" disabled={!p.question.trim() || p.connection !== 'connected'}><Send size={16} /></button>
          </form>
          {p.onCallNames.length === 0 && <p className="mm-fine mm-row" style={{ gap: 6 }}><Users size={14} aria-hidden /> No specialists are on call right now.</p>}
        </div>
      </aside>
      {p.ended && <EndedCard onContinue={p.onContinue} />}
    </div>
  )
}

function EndedCard({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="mm-overlay" role="dialog" aria-modal="true" aria-labelledby="mm-ended-t">
      <div className="mm-modal mm-ended">
        <div className="mm-ended__ic"><CircleCheck size={28} aria-hidden /></div>
        <h2 id="mm-ended-t" className="mm-h3">The demo has ended</h2>
        <p className="mm-caption">Thanks for your time. A recap is on its way to your inbox.</p>
        <Button size="lg" onClick={onContinue} autoFocus>Continue</Button>
      </div>
    </div>
  )
}
