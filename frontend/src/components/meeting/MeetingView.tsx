import {
  ParticipantTile,
  RoomAudioRenderer,
  TrackToggle,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import type { ReactNode } from 'react'
import { LogOut, PhoneOff, Play } from 'lucide-react'
import type { DemoSession, ParticipantRole } from '@metamate/shared'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import ProductScreen from './ProductScreen'
import { participantRole, ROLE_LABELS } from './participantRoles'

interface MeetingViewProps {
  session: DemoSession
  role: ParticipantRole
  busy: 'start' | 'end' | null
  error: string | null
  mediaWarning: string | null
  onDismissMediaWarning: () => void
  onStart: () => void
  onLeave: () => void
  onEnd: () => void
  /** Hand-off status (prospect), shown above the stage. Rendered inside LiveKitRoom, so it may use LiveKit hooks. */
  banner?: ReactNode
  /** Extra side panel content, e.g. the expert's hand-off controls. */
  sidePanel?: ReactNode
  /** Live transcript, shown under the participants. */
  transcript?: ReactNode
  /** Extra footer controls, e.g. "Talk to a human". */
  extraControls?: ReactNode
  /** Discreet notice when live updates (WebSocket) are interrupted; null when all is well. */
  liveUpdatesNotice?: string | null
}

/** Everything inside the connected LiveKit room. Must be rendered inside <LiveKitRoom>. */
export default function MeetingView(props: MeetingViewProps) {
  const connection = useConnectionState()
  const participants = useParticipants()
  const { localParticipant } = useLocalParticipant()
  // One tile per participant: camera if published, otherwise a placeholder with their name.
  const cameraTracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], { onlySubscribed: false }).filter(
    (ref) => participantRole(ref.participant) !== 'AGENT',
  )
  // Only the prospect who owns the demo can end it for everyone (backend enforces this too).
  const canEnd = props.role === 'PROSPECT'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {connection === ConnectionState.Reconnecting && (
        <div role="status" className="bg-amber-500/90 px-4 py-1.5 text-center text-sm text-black">
          Connection lost: reconnecting…
        </div>
      )}
      {props.liveUpdatesNotice && connection !== ConnectionState.Reconnecting && (
        <div role="status" className="px-4 py-1 text-center text-xs text-muted-foreground">
          {props.liveUpdatesNotice}
        </div>
      )}
      {props.banner}
      {connection === ConnectionState.Connecting && (
        <div role="status" className="px-4 py-1.5 text-center text-sm opacity-80">
          Connecting to the meeting…
        </div>
      )}
      {(props.error || props.mediaWarning) && (
        <div className="space-y-2 px-4 pt-3">
          {props.error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{props.error}</AlertDescription>
            </Alert>
          )}
          {props.mediaWarning && (
            <Alert role="status">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{props.mediaWarning}</span>
                <Button size="sm" variant="ghost" onClick={props.onDismissMediaWarning}>
                  Dismiss
                </Button>
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        <section aria-label="Product screen" className="min-h-[240px] flex-1">
          <ProductScreen />
        </section>

        <aside className="flex w-full flex-col gap-3 overflow-y-auto lg:w-80">
          {props.sidePanel}
          <section aria-label="Participant videos" className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {cameraTracks.map((trackRef) => (
              <ParticipantTile key={`${trackRef.participant.identity}-${trackRef.source}`} trackRef={trackRef} className="aspect-video" />
            ))}
          </section>
          <section aria-labelledby="participants-heading" className="rounded-lg border p-3 text-sm">
            <h2 id="participants-heading" className="mb-2 font-medium">
              In this call ({participants.length})
            </h2>
            <ul className="space-y-1">
              {participants.map((participant) => {
                const role = participantRole(participant)
                return (
                  <li key={participant.identity} className="flex justify-between gap-2">
                    <span className="truncate">
                      {participant.name || 'Participant'}
                      {participant.identity === localParticipant.identity && ' (you)'}
                    </span>
                    <span className="shrink-0 opacity-70">{role ? ROLE_LABELS[role] : ''}</span>
                  </li>
                )
              })}
            </ul>
          </section>
          {props.transcript}
        </aside>
      </div>

      <footer className="flex flex-wrap items-center justify-center gap-2 border-t px-4 py-3" aria-label="Meeting controls">
        <TrackToggle source={Track.Source.Microphone} className="lk-button">
          Microphone
        </TrackToggle>
        <TrackToggle source={Track.Source.Camera} className="lk-button">
          Camera
        </TrackToggle>
        {props.session.status === 'READY' && (
          <button type="button" className="lk-button" onClick={props.onStart} disabled={props.busy !== null}>
            <Play className="size-4" aria-hidden="true" /> {props.busy === 'start' ? 'Starting…' : 'Start demo'}
          </button>
        )}
        {props.extraControls}
        <button type="button" className="lk-button" onClick={props.onLeave} disabled={props.busy !== null}>
          <LogOut className="size-4" aria-hidden="true" /> Leave
        </button>
        {canEnd && (
          <button type="button" className="lk-disconnect-button" onClick={props.onEnd} disabled={props.busy !== null}>
            <PhoneOff className="size-4" aria-hidden="true" /> {props.busy === 'end' ? 'Ending…' : 'End demo for everyone'}
          </button>
        )}
      </footer>
      <RoomAudioRenderer />
    </div>
  )
}
