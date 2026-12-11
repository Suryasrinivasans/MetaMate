import { Search, PhoneCall, Star } from 'lucide-react'
import { Avatar } from '@/common/components/Avatar'
import { Pill } from '@/common/components/Pill'
import { Table } from '@/common/components/Table'
import { SegmentedControl } from '@/common/components/SegmentedControl'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { CountUp } from '@/admin/analytics/components/CountUp'
import type { CallRow } from '@/admin/analytics/types'
import type { AnalyticsTab } from '@/admin/analytics/AnalyticsOverviewPage'
import { fmtDateTime } from '@/common/lib/format'
import '@/admin/admin.css'

export interface CallsPageProps {
  tab: AnalyticsTab
  onTabChange: (t: AnalyticsTab) => void
  calls: CallRow[]
  search: string
  onSearchChange: (q: string) => void
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpen: (id: string) => void
}

export function CallsPage(p: CallsPageProps) {
  const q = p.search.trim().toLowerCase()
  const rows = p.calls.filter((c) => !q || `${c.clientName} ${c.company} ${c.productName} ${c.outcome}`.toLowerCase().includes(q))
  const n = p.calls.length
  const avg = n ? Math.round(p.calls.reduce((t, c) => t + c.durationMin, 0) / n) : 0
  const human = p.calls.filter((c) => c.pulledIn).length
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">Analytics</h1><p>Every demo call, newest first.</p></div>
        <SegmentedControl label="Analytics section" value={p.tab} onChange={p.onTabChange} segments={[{ value: 'overview', label: 'Overview' }, { value: 'calls', label: 'Calls' }]} />
      </div>
      {p.loading ? <LoadingRegion label="Loading calls"><div className="mm-col"><div className="mm-grid-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={88} radius={18} />)}</div>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}</div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : !n ? <EmptyState icon={<PhoneCall size={24} />} title="No calls yet" body="Each finished demo shows up here with what was asked and who helped." />
        : (
          <>
            <div className="mm-grid-4 mm-an__kpis">
              <div className="mm-card"><span className="mm-label">Demos</span><b className="mm-an__big"><CountUp value={n} /></b></div>
              <div className="mm-card"><span className="mm-label">Avg. duration</span><b className="mm-an__big"><CountUp value={avg} /><small> min</small></b></div>
              <div className="mm-card"><span className="mm-label">Human-assisted</span><b className="mm-an__big"><CountUp value={Math.round((human / n) * 100)} /><small>%</small></b></div>
              <div className="mm-card"><span className="mm-label">Follow-ups</span><b className="mm-an__big"><CountUp value={p.calls.filter((c) => /follow|trial|proposal/i.test(c.outcome)).length} /></b></div>
            </div>
            <div className="mm-people__search" style={{ margin: '16px 0 12px', maxWidth: 360 }}><Search size={16} aria-hidden /><label className="mm-sr-only" htmlFor="mm-calls-q">Search calls</label><input id="mm-calls-q" className="mm-input" placeholder="Search by client, product or outcome" value={p.search} onChange={(e) => p.onSearchChange(e.target.value)} /></div>
            {rows.length ? <Table caption="Calls" maxHeight={560} rows={rows} rowKey={(c) => c.id} onRowClick={(c) => p.onOpen(c.id)} columns={[
              { key: 'w', header: 'When', render: (c) => <span style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(c.at)}</span> },
              { key: 'c', header: 'Client', render: (c) => <span className="mm-row" style={{ gap: 10, minWidth: 0 }}><Avatar name={c.clientName} size={30} /><span className="mm-col" style={{ gap: 0, minWidth: 0 }}><b className="mm-truncate" title={c.clientName}>{c.clientName}</b><span className="mm-fine mm-truncate" title={c.company}>{c.company}</span></span></span> },
              { key: 'p', header: 'Product', render: (c) => <span className="mm-truncate" style={{ display: 'block' }} title={c.productName}>{c.productName}</span> },
              { key: 'd', header: 'Length', render: (c) => `${c.durationMin} min` },
              { key: 'h', header: 'Teammate', render: (c) => c.pulledIn ? <span className="mm-row" style={{ gap: 6 }}><Avatar name={c.pulledIn} size={22} /><span className="mm-truncate">{c.pulledIn.split(' ')[0]}</span></span> : <span className="mm-fine">MetaMate only</span> },
              { key: 'r', header: 'Rating', render: (c) => c.rating ? <span className="mm-row" style={{ gap: 2 }} aria-label={`${c.rating} of 5`}>{Array.from({ length: c.rating }, (_, i) => <Star key={i} size={13} className="mm-star" aria-hidden />)}</span> : <span className="mm-fine">—</span> },
              { key: 'o', header: 'Outcome', render: (c) => <Pill tone="live" dot={false}>{c.outcome}</Pill> },
            ]} /> : <EmptyState icon={<Search size={22} />} title="No calls match" body="Try another search." />}
          </>
        )}
    </div>
  )
}
