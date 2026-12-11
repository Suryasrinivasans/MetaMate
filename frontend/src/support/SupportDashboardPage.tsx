import { CalendarX2, BarChart3, ChevronRight, CalendarDays, ListOrdered, History } from 'lucide-react'
import type { Availability, DemoSummary } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { Pill, availabilityLabel } from '@/common/components/Pill'
import { Select } from '@/common/components/Select'
import { SegmentedControl } from '@/common/components/SegmentedControl'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { ComingSoon } from '@/common/components/ComingSoon'
import { DemoRow } from '@/common/components/DemoRow'
import { LineArt } from '@/common/components/LineArt'
import { HandoffBrief } from '@/meeting/components/HandoffBrief'
import type { HandoffBriefData } from '@/meeting/components/HandoffBrief'
import { fmtDate, fmtTime, fmtDateLong } from '@/common/lib/format'
import '@/support/support.css'

export type SupportTab = 'upcoming' | 'past'

export interface PastDemo {
  id: string
  demo: DemoSummary
  outcome: string
  summary: string
  durationLabel: string
  /** Name of the teammate who was pulled in, if any. */
  pulledInName: string | null
  /** False when there is no analytics yet (e.g. a no-show). */
  hasAnalytics: boolean
}

export interface SupportDashboardPageProps {
  user: { id: string; firstName: string; fullName: string; role: string; status: Availability }
  onChangeStatus: (s: Availability) => void
  /** Live pull-in request (or the call you are in). null when nothing is happening. */
  handoff: { state: 'pending' | 'joined'; brief: HandoffBriefData } | null
  onAccept: () => void
  onSnooze: () => void
  onDecline: () => void
  accepting: boolean

  tab: SupportTab
  onTabChange: (t: SupportTab) => void
  upcoming: DemoSummary[]
  past: PastDemo[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpenDemo: (id: string) => void
  onOpenCall: (pastId: string) => void
}

export function SupportDashboardPage(p: SupportDashboardPageProps) {
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">Hi {p.user.firstName}</h1><p>{p.user.role} · MetaMate pings you when a client needs you.</p></div>
        <div className="mm-sd__status">
          <Pill tone={p.user.status}>{availabilityLabel[p.user.status]}</Pill>
          <div style={{ width: 200 }}>
            <Select label="Your status" hideLabel value={p.user.status} onChange={p.onChangeStatus}
              options={[{ value: 'available', label: 'Available for pull-ins' }, { value: 'busy', label: 'In a meeting' }, { value: 'offline', label: 'Offline' }]} />
          </div>
        </div>
      </div>
      {p.user.status !== 'available' && !p.handoff && <p className="mm-sd__note" role="status">MetaMate won't pull you into demos while you're {p.user.status === 'busy' ? 'in a meeting' : 'offline'}.</p>}

      {p.handoff && <div className="mm-sd__brief"><HandoffBrief brief={p.handoff.brief} state={p.handoff.state} onAccept={p.onAccept} onSnooze={p.onSnooze} onDecline={p.onDecline} accepting={p.accepting} /></div>}

      <div className="mm-row mm-sd__tabs">
        <h2 className="mm-h3 mm-grow">Demos on your products</h2>
        <SegmentedControl label="Demo list" value={p.tab} onChange={p.onTabChange}
          segments={[{ value: 'upcoming', label: 'Upcoming', icon: <ListOrdered size={14} aria-hidden />, count: p.loading ? undefined : p.upcoming.length }, { value: 'past', label: 'Past', icon: <History size={14} aria-hidden /> }]} />
        <ComingSoon inline label="Calendar soon"><Button variant="secondary" size="sm" icon={<CalendarDays size={14} />}>Calendar</Button></ComingSoon>
      </div>

      {p.loading ? <LoadingRegion label="Loading demos"><div className="mm-col">{[0, 1, 2].map((i) => <Skeleton key={i} height={88} radius={18} />)}</div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : p.tab === 'upcoming' ? <Upcoming demos={p.upcoming} onOpen={p.onOpenDemo} />
        : <Past items={p.past} me={p.user.fullName} onOpen={p.onOpenCall} />}
    </div>
  )
}

function Upcoming({ demos, onOpen }: { demos: DemoSummary[]; onOpen: (id: string) => void }) {
  if (!demos.length) return <EmptyState icon={<CalendarX2 size={24} />} title="No demos on your products" body="MetaMate books demos automatically. If a client needs you, you'll be pulled in live." />
  const groups = demos.reduce<{ key: string; items: DemoSummary[] }[]>((acc, d) => {
    const key = new Date(d.startsAt).toDateString()
    const g = acc.find((x) => x.key === key)
    if (g) g.items.push(d); else acc.push({ key, items: [d] })
    return acc
  }, [])
  return (
    <div className="mm-col" style={{ gap: 20 }}>
      {groups.map((g) => (
        <section key={g.key} aria-label={fmtDateLong(g.items[0].startsAt)} className="mm-col" style={{ gap: 8 }}>
          <h3 className="mm-sd__day">{fmtDateLong(g.items[0].startsAt)} <span className="mm-fine">{g.items.length} demo{g.items.length > 1 ? 's' : ''}</span></h3>
          {g.items.map((d) => <DemoRow key={d.id} demo={d} onOpen={onOpen} />)}
        </section>
      ))}
    </div>
  )
}

function Past({ items, me, onOpen }: { items: PastDemo[]; me: string; onOpen: (id: string) => void }) {
  if (!items.length) return <EmptyState icon={<BarChart3 size={24} />} title="No past demos yet" body="Once a demo of one of your products is over, its analytics show up here." />
  return (
    <div className="mm-col" style={{ gap: 8 }}>
      {items.map((x) => (
        <button key={x.id} type="button" className="mm-demorow" onClick={() => onOpen(x.id)} disabled={!x.hasAnalytics}>
          <span className="mm-demorow__time"><b>{fmtDate(x.demo.startsAt)}</b><span>{fmtTime(x.demo.startsAt)} · {x.durationLabel}</span></span>
          <span className="mm-demorow__art"><LineArt tone={x.demo.productTone} name={x.demo.productName} cols={22} /></span>
          <span className="mm-grow mm-demorow__main"><b className="mm-truncate">Demo with {x.demo.client.name}</b><span className="mm-truncate">{x.hasAnalytics ? x.summary : 'No analytics: the client did not join'}</span></span>
          <span className="mm-row" style={{ gap: 8, flex: 'none' }}>
            <Pill tone="neutral" dot={false}>{x.pulledInName ? (x.pulledInName === me ? 'You joined' : `${x.pulledInName} joined`) : 'MetaMate only'}</Pill>
            <Pill tone={x.hasAnalytics ? 'live' : 'offline'} dot={false}>{x.outcome}</Pill>
          </span>
          <ChevronRight size={18} className="mm-demorow__go" aria-hidden />
        </button>
      ))}
    </div>
  )
}
