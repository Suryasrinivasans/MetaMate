import { useEffect, useRef } from 'react'
import type { PointerEvent } from 'react'
import { Mic, MicOff, Video, VideoOff, Captions, CaptionsOff, MessageSquare, Hand, PhoneOff, Maximize2, Minimize2 } from 'lucide-react'
import type { TalkState } from '@/meeting/types'

export interface ControlDockProps {
  micOn: boolean
  cameraOn: boolean
  captionsOn: boolean
  transcriptOpen: boolean
  talk: TalkState
  /** Raise hand = ask for a human. Disabled while a teammate is already requested or in the call. */
  canRaiseHand: boolean
  fullscreen: boolean
  onToggleMic: () => void
  onToggleCamera: () => void
  onToggleCaptions: () => void
  onToggleTranscript: () => void
  onRaiseHand: () => void
  onLeave: () => void
  onToggleFullscreen: () => void
  /** Hold-to-talk. Called on press; then either onTalkEnd (released after holding) or onTalkLock (quick tap: hands-free). */
  onTalkStart: () => void
  onTalkEnd: () => void
  onTalkLock: () => void
  /** Sends what was said while locked (tap again or Send). */
  onTalkSend: () => void
  /** 'bar' = dock under the screen; 'floating' = glass dock in full screen. */
  variant?: 'bar' | 'floating'
  /** Full-screen only: controls fade out after inactivity; hold-to-talk never hides. */
  hidden?: boolean
}

const TAP_MS = 300

/** Meeting controls including hold-to-talk (pointer, touch and Space bar). */
export function ControlDock(p: ControlDockProps) {
  const downAt = useRef(0)
  const talkRef = useRef(p.talk)
  talkRef.current = p.talk
  const cb = useRef(p)
  cb.current = p

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    const kd = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || typing(e.target)) return
      e.preventDefault()
      if (talkRef.current === 'locked') cb.current.onTalkSend(); else cb.current.onTalkStart()
    }
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e.target) && talkRef.current === 'holding') cb.current.onTalkEnd() }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  }, [])

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    if (p.talk === 'locked') { p.onTalkSend(); downAt.current = -1; return }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* not supported */ }
    downAt.current = Date.now(); p.onTalkStart()
  }
  const up = () => {
    if (downAt.current <= 0) return
    const held = Date.now() - downAt.current; downAt.current = 0
    if (held < TAP_MS) p.onTalkLock(); else p.onTalkEnd()
  }
  const talking = p.talk !== 'idle'
  const talkLabel = p.talk === 'locked' ? 'Tap to send' : p.talk === 'holding' ? 'Release to send' : 'Hold to talk'

  const btn = (label: string, on: boolean, icon: React.ReactNode, onClick: () => void, extra = '', disabled = false) => (
    <button type="button" className={`mm-ctl ${extra}`} aria-label={label} aria-pressed={on} title={label} onClick={onClick} disabled={disabled}>{icon}</button>
  )
  return (
    <div className={`mm-dock mm-dock--${p.variant ?? 'bar'} ${p.hidden ? 'is-hidden' : ''}`}>
      <div className="mm-dock__group" role="toolbar" aria-label="Call controls">
        {btn(p.micOn ? 'Mute microphone' : 'Unmute microphone', !p.micOn, p.micOn ? <Mic size={20} /> : <MicOff size={20} />, p.onToggleMic, p.micOn ? '' : 'is-off')}
        {btn(p.cameraOn ? 'Turn camera off' : 'Turn camera on', !p.cameraOn, p.cameraOn ? <Video size={20} /> : <VideoOff size={20} />, p.onToggleCamera, p.cameraOn ? '' : 'is-off')}
        {btn(p.captionsOn ? 'Hide captions' : 'Show captions', !p.captionsOn, p.captionsOn ? <Captions size={20} /> : <CaptionsOff size={20} />, p.onToggleCaptions, p.captionsOn ? '' : 'is-off')}
        {btn(p.transcriptOpen ? 'Hide transcript' : 'Show transcript', p.transcriptOpen, <MessageSquare size={20} />, p.onToggleTranscript, p.transcriptOpen ? 'is-active' : '')}
        {btn('Ask for a human', false, <Hand size={20} />, p.onRaiseHand, '', !p.canRaiseHand)}
        <span className="mm-dock__sep" aria-hidden />
        {btn(p.fullscreen ? 'Exit full screen' : 'Full screen', p.fullscreen, p.fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />, p.onToggleFullscreen)}
        <button type="button" className="mm-ctl is-leave" aria-label="Leave demo" title="Leave demo" onClick={p.onLeave}><PhoneOff size={20} /></button>
      </div>
      <span className="mm-dock__hint" aria-hidden>Hold <kbd>Space</kbd></span>
      <button type="button" className={`mm-talk ${talking ? 'is-on' : ''}`} aria-pressed={talking} aria-label={`${talkLabel}. You can also hold the Space bar.`}
        onPointerDown={down} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
        <span className="mm-talk__ic" aria-hidden>{talking ? <span className="mm-talk__dot" /> : <Mic size={20} />}</span>
        <span className="mm-talk__label">{talkLabel}</span>
      </button>
    </div>
  )
}
