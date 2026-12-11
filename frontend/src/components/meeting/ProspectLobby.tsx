import { Calendar, Video } from 'lucide-react'
import type { DemoLobby, HandoffBundle } from '@metamate/shared'
import { Avatar, GlassOrb } from '@/components/mm/Orb'
import LiveOrb from '@/components/orb/LiveOrb'
import HandoffBrief from './HandoffBrief'
import { roleName } from './EscalationOverlay'

function whenLabel(lobby: DemoLobby): string {
  const iso = lobby.scheduledFor
  if (!iso) return 'Ready now'
  const d = new Date(iso)
  return d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

interface LobbyProps {
  lobby: DemoLobby
  handoff: HandoffBundle | null
  handoffError: string | null
  joining: boolean
  title?: string
  message?: string | null
  error?: string | null
  onJoin: () => void
}

/** Pre-call screen. Prospect: product, who is on standby, Join. Teammate: the handoff brief, then Join. */
export default function ProspectLobby({ lobby, handoff, handoffError, joining, title, message, error, onJoin }: LobbyProps) {
  const isTeammate = lobby.role === 'HUMAN'
  const notReady = lobby.status === 'CREATED' || lobby.status === 'INITIALIZING'
  return (
    <div className="lobby">
      <div className="lobbyL">
        <div className="row" style={{ gap: 10 }}>
          <span className="pill blue">
            <Calendar size={12} aria-hidden="true" /> {whenLabel(lobby)}
          </span>
          {isTeammate && <span className="pill off">You’re joining as the team</span>}
        </div>
        <h1 className="h1" style={{ fontSize: 'clamp(40px, 6vw, 64px)', letterSpacing: -1.6 }}>
          {title ?? (isTeammate ? `Join the ${lobby.product.name} demo` : `Your demo of ${lobby.product.name}`)}
        </h1>
        <p className="h3 mut" style={{ fontWeight: 400, fontFamily: 'var(--font)', fontSize: 19, lineHeight: 1.5, maxWidth: 520 }}>
          {message ??
            (isTeammate
              ? `${lobby.prospect.name} asked for a person. Read the brief, then join: MetaMate will go quiet while you talk.`
              : 'MetaMate will walk you through the product live and answer your questions. A real person is on standby whenever you need one.')}
        </p>

        {!isTeammate && (
          <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
            <div className="pcard">
              <Avatar name={lobby.prospect.name} size={48} />
              <div>
                <div className="t17s">{lobby.prospect.name}</div>
                <div className="cap mut">{lobby.prospect.company ?? 'You'}</div>
              </div>
            </div>
            <div className="pcard">
              {lobby.standby ? <Avatar name={lobby.standby.name} size={48} /> : <GlassOrb size={48} />}
              <div>
                <div className="t17s">{lobby.standby ? lobby.standby.name : 'MetaMate team'}</div>
                <div className="cap mut">{lobby.standby ? `${roleName(lobby.standby.role)} · on standby` : 'Available on request'}</div>
              </div>
            </div>
          </div>
        )}

        {isTeammate && handoff && <HandoffBrief bundle={handoff} />}
        {isTeammate && handoffError && <p className="mm-note">{handoffError}</p>}
        {error && (
          <p className="mm-error" role="alert">
            {error}
          </p>
        )}

        <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <button type="button" className="btn" style={{ padding: '14px 28px', fontSize: 18 }} onClick={onJoin} disabled={joining || notReady}>
            <Video size={18} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
            {joining ? 'Joining…' : notReady ? 'Getting the room ready…' : title ? 'Rejoin the call' : 'Join the call'}
          </button>
          <span className="fine mut">No download or sign-in needed · your browser will ask for camera and microphone</span>
        </div>
      </div>
      <div className="lobbyR" aria-hidden="true">
        <LiveOrb size={480} />
        <div className="botcap">
          <GlassOrb size={22} /> <b>MetaMate</b> <span className="mut">is ready when you are</span>
        </div>
      </div>
    </div>
  )
}
