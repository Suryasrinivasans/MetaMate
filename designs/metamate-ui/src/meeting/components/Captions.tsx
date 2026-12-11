import { Orb } from '@/common/components/Orb'
import { Avatar } from '@/common/components/Avatar'
import type { Caption } from '@/meeting/types'

export interface CaptionsProps { caption: Caption | null; /** Live words while the client holds to talk. */ listeningText?: string | null; listening?: boolean }

/** Caption bar floating over the bottom of the product screen. */
export function Captions({ caption, listeningText, listening }: CaptionsProps) {
  if (listening) {
    return (
      <div className="mm-captions mm-captions--listen" aria-live="polite">
        <span className="mm-captions__who mm-captions__who--you">You</span>
        <p>{listeningText || 'Listening…'}</p>
        <span className="mm-wave" aria-hidden>{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} style={{ animationDelay: `${i * 0.09}s` }} />)}</span>
      </div>
    )
  }
  if (!caption) return null
  return (
    <div className="mm-captions" aria-live="polite">
      {caption.speaker === 'ai' ? <Orb size={34} label="" state="speaking" /> : <Avatar name={caption.name} size={34} />}
      <div className="mm-grow">
        <span className={`mm-captions__who ${caption.speaker === 'ai' ? 'mm-captions__who--ai' : ''}`}>{caption.name}</span>
        <p>{caption.text}</p>
      </div>
    </div>
  )
}
