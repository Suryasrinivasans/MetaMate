import { CalendarDays, Video, VideoOff, Mic, MicOff, LinkIcon, AlertTriangle, CalendarX2 } from 'lucide-react'
import { Orb } from '@/common/components/Orb'
import { Avatar } from '@/common/components/Avatar'
import { AvatarStack } from '@/common/components/AvatarStack'
import { Button } from '@/common/components/Button'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { ErrorState } from '@/common/components/ErrorState'
import { EmptyState } from '@/common/components/EmptyState'
import { Logo } from '@/common/components/Logo'
import { fmtDateTime } from '@/common/lib/format'
import '@/meeting/meeting.css'

export type DeviceState = 'on' | 'off' | 'blocked'
/** early: before the start window · ready: can join · ended: the demo is over · cancelled: the link was cancelled */
export type LobbyStatus = 'early' | 'ready' | 'ended' | 'cancelled'

export interface LobbyDemo {
  productName: string
  startsAt: string
  durationMin: number
  clientName: string
  company: string
  /** Specialists on call for this product. */
  onCallNames: string[]
  onCallRoles: string[]
}

export interface ProspectLobbyPageProps {
  loading: boolean
  error: string | null
  onRetry: () => void
  /** null when the link is invalid or expired. */
  demo: LobbyDemo | null
  status: LobbyStatus
  /** Pre-formatted by the app, e.g. "in 12 min", "starting soon". */
  startsInLabel?: string
  camera: DeviceState
  mic: DeviceState
  onToggleCamera: () => void
  onToggleMic: () => void
  onJoin: () => void
  joining: boolean
}

export function ProspectLobbyPage(p: ProspectLobbyPageProps) {
  return (
    <div className="mm-lobby-page">
      <header className="mm-lobby-top"><Logo /></header>
      <main className="mm-lobby" id="mm-main">
        {p.loading ? <LobbySkeleton /> : p.error ? <div className="mm-lobby__state"><ErrorState message={p.error} onRetry={p.onRetry} /></div>
          : !p.demo ? <div className="mm-lobby__state"><EmptyState icon={<LinkIcon size={24} />} title="This demo link isn't valid" body="It may have expired or been replaced. Check the latest invite in your email, or request a new demo." /></div>
          : <Lobby {...p} demo={p.demo} />}
      </main>
    </div>
  )
}

function Lobby(p: ProspectLobbyPageProps & { demo: LobbyDemo }) {
  const d = p.demo
  const closed = p.status === 'ended' || p.status === 'cancelled'
  const dev = (kind: 'camera' | 'mic', s: DeviceState, toggle: () => void) => {
    const on = s === 'on'
    const Ic = kind === 'camera' ? (on ? Video : VideoOff) : (on ? Mic : MicOff)
    const name = kind === 'camera' ? 'Camera' : 'Microphone'
    return (
      <button type="button" className={`mm-dev ${on ? '' : 'is-off'} ${s === 'blocked' ? 'is-blocked' : ''}`} onClick={toggle} disabled={s === 'blocked' || closed}
        aria-pressed={on} aria-label={s === 'blocked' ? `${name} blocked by the browser` : `${name} ${on ? 'on' : 'off'}`}>
        <Ic size={18} aria-hidden /><span>{s === 'blocked' ? 'Blocked' : on ? 'On' : 'Off'}</span>
      </button>
    )
  }
  return (
    <div className="mm-lobby__grid">
      <div className="mm-lobby__info">
        <span className="mm-lobby__when"><CalendarDays size={16} aria-hidden />{fmtDateTime(d.startsAt)} · {d.durationMin} min</span>
        <h1 className="mm-h1 mm-lobby__title">Your demo of <span className="mm-break">{d.productName}</span></h1>
        <p className="mm-lobby__lead">MetaMate walks you through the product live and answers your questions. If you'd like a human, it brings in the right specialist from the team.</p>
        {p.status === 'cancelled' && <div className="mm-notice mm-notice--warn" role="alert"><CalendarX2 size={18} aria-hidden /><span>This demo was cancelled. Check your email for a new time.</span></div>}
        {p.status === 'ended' && <div className="mm-notice" role="status"><CalendarX2 size={18} aria-hidden /><span>This demo has ended. A recap is on its way to your inbox.</span></div>}
        <div className="mm-lobby__people">
          <div className="mm-pcard"><Avatar name={d.clientName} size={44} /><div className="mm-grow"><b className="mm-truncate">{d.clientName}</b><span className="mm-truncate">{d.company} · You</span></div></div>
          <div className="mm-pcard">{d.onCallNames.length ? <AvatarStack names={d.onCallNames} size={36} /> : <span className="mm-ptile__none" aria-hidden>?</span>}
            <div className="mm-grow"><b>{d.onCallNames.length ? `${d.onCallNames.length} specialist${d.onCallNames.length === 1 ? '' : 's'} on call` : 'Specialists on request'}</b><span className="mm-truncate">{d.onCallRoles.join(' · ') || 'MetaMate brings one in if you ask'}</span></div></div>
        </div>
        <div className="mm-lobby__devices" aria-label="Your devices">{dev('camera', p.camera, p.onToggleCamera)}{dev('mic', p.mic, p.onToggleMic)}</div>
        {(p.camera === 'blocked' || p.mic === 'blocked') && <p className="mm-fine mm-lobby__blocked"><AlertTriangle size={14} aria-hidden /> Your browser blocked {p.camera === 'blocked' && p.mic === 'blocked' ? 'the camera and microphone' : p.camera === 'blocked' ? 'the camera' : 'the microphone'}. You can still join and type your questions.</p>}
        <div className="mm-lobby__cta">
          <Button size="lg" icon={<Video size={18} />} onClick={p.onJoin} loading={p.joining} disabled={closed || p.status === 'early'}>
            {p.status === 'early' ? `Opens ${p.startsInLabel ?? 'soon'}` : p.joining ? 'Joining…' : 'Join demo'}
          </Button>
          <span className="mm-fine">{p.status === 'early' ? 'You can join 10 minutes before the start.' : 'No download or sign-in needed'}</span>
        </div>
      </div>
      <div className="mm-lobby__bot" aria-hidden>
        <Orb size={300} face label="" state={p.joining ? 'speaking' : 'idle'} />
        <span className="mm-lobby__botcap"><Orb size={20} label="" /> <b>MetaMate</b> · your AI demo guide</span>
      </div>
    </div>
  )
}

function LobbySkeleton() {
  return (
    <LoadingRegion label="Loading your demo">
      <div className="mm-lobby__grid">
        <div className="mm-lobby__info"><Skeleton width={220} height={32} radius={999} /><Skeleton width="80%" height={56} /><Skeleton width="60%" height={56} /><Skeleton width="90%" height={18} /><div className="mm-lobby__people"><Skeleton height={72} radius={18} /><Skeleton height={72} radius={18} /></div><Skeleton width={180} height={52} radius={999} /></div>
        <div className="mm-lobby__bot"><Skeleton width={300} height={300} radius="50%" /></div>
      </div>
    </LoadingRegion>
  )
}
