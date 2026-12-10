import { useParticipants, useTracks, VideoTrack } from '@livekit/components-react'
import { Track } from 'livekit-client'
import { MonitorPlay } from 'lucide-react'
import { isAgentParticipant } from './participantRoles'

/**
 * Main stage: the AI agent's live product screen (its LiveKit screen_share track).
 * Shows a truthful waiting state until the agent has actually joined and shared.
 * Dev B: publish the browser as Track.Source.ScreenShare from identity agent-<sessionId>.
 */
export default function ProductScreen() {
  const agentScreens = useTracks([Track.Source.ScreenShare], { onlySubscribed: true }).filter((ref) =>
    isAgentParticipant(ref.participant),
  )
  const agentPresent = useParticipants().some(isAgentParticipant)
  const screen = agentScreens[0]

  if (screen) {
    return (
      <figure className="relative h-full w-full">
        {/* object-contain keeps the product screen's aspect ratio */}
        <VideoTrack trackRef={screen} className="h-full w-full rounded-lg bg-black object-contain" />
        <figcaption className="absolute top-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
          Live product screen · shared by {screen.participant.name || 'MetaMate agent'}
        </figcaption>
      </figure>
    )
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center" role="status">
      <MonitorPlay className="size-10 opacity-60" aria-hidden="true" />
      <p className="font-medium">{agentPresent ? 'The MetaMate agent is here' : "The MetaMate agent hasn't joined yet"}</p>
      <p className="max-w-sm text-sm opacity-70">
        {agentPresent
          ? 'The product screen will appear here when the agent starts sharing it.'
          : 'The live product screen will appear here once the agent joins. You can talk with anyone already in the call.'}
      </p>
    </div>
  )
}
