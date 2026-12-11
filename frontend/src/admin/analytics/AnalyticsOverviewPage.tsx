import { BarChart3, Send, TriangleAlert, Users, ChevronRight, CheckCircle2, MessageSquare } from 'lucide-react'
import { ErrorState } from '@/common/components/ErrorState'
import { EmptyState } from '@/common/components/EmptyState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { SegmentedControl } from '@/common/components/SegmentedControl'
import { Gauge } from '@/admin/analytics/components/Gauge'
import { CountUp } from '@/admin/analytics/components/CountUp'
import type { AnalyticsKpis, FeedItem, TopicCount } from '@/admin/analytics/types'
import '@/admin/admin.css'

export type AnalyticsTab = 'overview' | 'calls'

export interface AnalyticsOverviewPageProps {
  tab: AnalyticsTab
  onTabChange: (t: AnalyticsTab) => void
  kpis: AnalyticsKpis | null
  /** Demos per day for the last 7 days, oldest first. */
  last7Days: { label: string; count: number }[]
  topics: TopicCount[]
  feed: FeedItem[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpenCall: (id: string) => void
  onOpenCalls: () => void
}

const TOPIC_COLORS = ['var(--mm-accent)', 'var(--mm-ink)', 'var(--mm-accent-300)', 'var(--mm-text-faint)', 'var(--mm-warn)']

export function AnalyticsOverviewPage(p: AnalyticsOverviewPageProps) {
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">Analytics</h1><p>How demos are going across every product.</p></div>
        <SegmentedControl label="Analytics section" value={p.tab} onChange={p.onTabChange} segments={[{ value: 'overview', label: 'Overview' }, { value: 'calls', label: 'Calls' }]} />
      </div>
      {p.loading ? <LoadingRegion label="Loading analytics"><div className="mm-an__hero"><Skeleton height={300} radius={22} /><Skeleton height={300} radius={22} /><Skeleton height={300} radius={22} /></div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : !p.kpis || p.kpis.demos === 0 ? <EmptyState icon={<BarChart3 size={24} />} title="No demos yet" body="Once MetaMate runs its first demo, you'll see how many were self-served, what clients asked and where they got stuck." />
        : <Overview {...p} kpis={p.kpis} />}
    </div>
  )
}

function Overview(p: AnalyticsOverviewPageProps & { kpis: AnalyticsKpis }) {
  const k = p.kpis
  const dmax = Math.max(1, ...p.last7Days.map((d) => d.count))
  const tmax = Math.max(1, ...p.topics.map((t) => t.count))
  return (
    <>
      <div className="mm-an__hero">
        <div className="mm-col">
          <section className="mm-card mm-an__stat"><span className="mm-label">Demos</span><b className="mm-an__big"><CountUp value={k.demos} /></b><span className="mm-fine">all time</span>
            <div className="mm-an__bars" role="img" aria-label={`Last 7 days: ${p.last7Days.map((d) => `${d.label} ${d.count}`).join(', ')}`}>
              {p.last7Days.map((d, i) => <span key={i} title={`${d.count} demo${d.count === 1 ? '' : 's'} · ${d.label}`} className={i === p.last7Days.length - 1 ? 'is-today' : ''} style={{ height: `${Math.max(8, (d.count / dmax) * 100)}%`, ['--i' as string]: i }} />)}
            </div>
          </section>
          <section className="mm-card mm-an__stat"><span className="mm-label">Avg. duration</span><b className="mm-an__big"><CountUp value={k.avgMinutes} delay={100} /><small> min</small></b>
            <ul className="mm-an__split">
              <li className="is-ok"><span aria-hidden><Send size={12} /></span>Follow-ups<b><CountUp value={k.followUps} delay={200} /></b></li>
              <li className="is-ai"><span aria-hidden><MessageSquare size={12} /></span>Questions<b><CountUp value={k.questions} delay={260} /></b></li>
              <li className="is-warn"><span aria-hidden><TriangleAlert size={12} /></span>Confusions<b><CountUp value={k.confusions} delay={320} /></b></li>
            </ul>
          </section>
        </div>
        <section className="mm-card mm-an__gauge"><h2 className="mm-label">Handled by MetaMate alone</h2><Gauge value={k.selfServedPct} label="Self-served" />
          <div className="mm-an__legend"><span><i className="is-ai" />MetaMate only · {k.demos - k.humanAssisted}</span><span><i className="is-human" />With a teammate · {k.humanAssisted}</span></div></section>
        <section className="mm-card mm-an__feed"><div className="mm-row"><h2 className="mm-label mm-grow">Recent activity</h2><span className="mm-an__live"><i aria-hidden />Live</span></div>
          <ul>{p.feed.slice(0, 6).map((f) => (
            <li key={f.id}><button type="button" className={`mm-an__fi is-${f.kind}`} onClick={() => p.onOpenCall(f.callId)}>
              <span className="mm-an__fk" aria-hidden>{f.kind === 'done' ? <CheckCircle2 size={14} /> : f.kind === 'human' ? <Users size={14} /> : <TriangleAlert size={14} />}</span>
              <span className="mm-grow mm-col" style={{ gap: 0, minWidth: 0 }}><b className="mm-truncate">{f.title}</b><span className="mm-fine mm-truncate">{f.detail}</span></span><span className="mm-fine">{f.when}</span></button></li>
          ))}</ul>
          {!p.feed.length && <p className="mm-fine">Nothing yet today.</p>}
        </section>
      </div>
      <div className="mm-grid-2" style={{ marginTop: 16 }}>
        <section className="mm-card mm-col"><h2 className="mm-label">Questions by topic</h2>
          {p.topics.length ? <ul className="mm-an__topics">{p.topics.map((t, j) => (
            <li key={t.label}><span className="mm-truncate"><i style={{ background: TOPIC_COLORS[j % TOPIC_COLORS.length] }} aria-hidden />{t.label}</span><span className="mm-an__track"><i style={{ width: `${(t.count / tmax) * 100}%`, background: TOPIC_COLORS[j % TOPIC_COLORS.length], ['--i' as string]: j }} /></span><b>{t.count}</b></li>
          ))}</ul> : <p className="mm-fine">No questions asked yet.</p>}
        </section>
        <section className="mm-card mm-col"><h2 className="mm-label">Next actions</h2>
          <ul className="mm-an__actions">
            <li><button type="button" onClick={p.onOpenCalls}><span className="mm-an__nb is-ok" aria-hidden><Send size={15} /></span><span className="mm-grow">{k.followUps} follow-ups to send</span><ChevronRight size={16} aria-hidden /></button></li>
            <li><button type="button" onClick={p.onOpenCalls}><span className="mm-an__nb is-warn" aria-hidden><TriangleAlert size={15} /></span><span className="mm-grow">{k.confusions} confusion point{k.confusions === 1 ? '' : 's'} to fix</span><ChevronRight size={16} aria-hidden /></button></li>
            <li><button type="button" onClick={p.onOpenCalls}><span className="mm-an__nb is-ink" aria-hidden><Users size={15} /></span><span className="mm-grow">{k.humanAssisted} human-assisted demo{k.humanAssisted === 1 ? '' : 's'} to review</span><ChevronRight size={16} aria-hidden /></button></li>
          </ul>
        </section>
      </div>
    </>
  )
}
