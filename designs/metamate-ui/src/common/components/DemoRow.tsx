import { ChevronRight, Sparkles } from 'lucide-react'
import type { DemoSummary } from '@/common/lib/types'
import { LineArt } from '@/common/components/LineArt'
import { Avatar } from '@/common/components/Avatar'
import { AvatarStack } from '@/common/components/AvatarStack'
import { Orb } from '@/common/components/Orb'
import { fmtTime, relativeStart } from '@/common/lib/format'

export interface DemoRowProps { demo: DemoSummary; onOpen: (id: string) => void; now?: Date; trailing?: React.ReactNode }

/** One upcoming demo: time, product art, client, who is on call. */
export function DemoRow({ demo: d, onOpen, now, trailing }: DemoRowProps) {
  const soon = new Date(d.startsAt).getTime() - (now ?? new Date()).getTime() < 24 * 3600000
  const onCall = d.onCall.filter((m) => m.status !== 'offline')
  return (
    <button type="button" className="mm-demorow" onClick={() => onOpen(d.id)} aria-label={`Demo with ${d.client.name}, ${d.productName}, ${fmtTime(d.startsAt)}`}>
      <span className="mm-demorow__time"><b>{fmtTime(d.startsAt)}</b><span>{d.durationMin} min</span>{soon && <em>{relativeStart(d.startsAt, now)}</em>}</span>
      <span className="mm-demorow__art"><LineArt tone={d.productTone} name={d.productName} cols={22} /></span>
      <span className="mm-grow mm-demorow__main">
        <b className="mm-truncate">Demo with {d.client.name}</b>
        <span className="mm-truncate">{d.productName} · {d.client.company}</span>
        {d.bookedBy === 'agent' && <span className="mm-demorow__flag"><Sparkles size={12} aria-hidden /> Booked by MetaMate · you may be pulled in</span>}
      </span>
      <span className="mm-demorow__people" aria-hidden>
        <span><Avatar name={d.client.name} size={30} /><i>Client</i></span>
        <span><Orb size={30} label="" /><i>MetaMate</i></span>
        <span><AvatarStack names={onCall.map((m) => m.name)} size={26} /><i>{onCall.length} on call</i></span>
      </span>
      {trailing ?? <ChevronRight size={18} className="mm-demorow__go" aria-hidden />}
    </button>
  )
}
