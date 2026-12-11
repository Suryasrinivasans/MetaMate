import { useParticipants, useTracks, VideoTrack } from '@livekit/components-react'
import { Track } from 'livekit-client'
import { GlassOrb } from '@/components/mm/Orb'
import { isAgentParticipant } from './participantRoles'

/**
 * The agent's live product screen (its LiveKit screen-share track), inside the dark stage.
 * Shows a truthful waiting state until the agent has actually joined and shared.
 */
export default function ProductScreen({ agentSpeaking }: { agentSpeaking: boolean }) {
  const agentScreens = useTracks([Track.Source.ScreenShare], { onlySubscribed: true }).filter((ref) => isAgentParticipant(ref.participant))
  const agentPresent = useParticipants().some(isAgentParticipant)
  const screen = agentScreens[0]

  if (screen) {
    return <VideoTrack trackRef={screen} className="mm-screen" aria-label="Live product screen shared by MetaMate" />
  }
  return (
    <div className="mm-screen mm-screen-wait" role="status">
      <GlassOrb size={88} speaking={agentSpeaking} label="MetaMate" />
      <p className="t17s">{agentPresent ? 'MetaMate is opening the product…' : 'Waiting for MetaMate to join'}</p>
      <p className="fine">
        {agentPresent
          ? 'The live product screen appears here as soon as MetaMate starts sharing it.'
          : 'The live product screen appears here once MetaMate joins the call.'}
      </p>
    </div>
  )
}
