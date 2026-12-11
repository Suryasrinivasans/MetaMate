import { ArrowLeft, Copy, Sparkles, UserPlus, Play, CalendarPlus, Pencil, AlertTriangle } from 'lucide-react'
import type { Client, DemoSummary, ProductCardData, TeamMember } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { IconButton } from '@/common/components/IconButton'
import { Avatar } from '@/common/components/Avatar'
import { Pill, availabilityLabel } from '@/common/components/Pill'
import { LineArt } from '@/common/components/LineArt'
import { Orb } from '@/common/components/Orb'
import { Table } from '@/common/components/Table'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { fmtDateTime, plural } from '@/common/lib/format'
import '@/admin/admin.css'

export interface ProductDetailPageProps {
  product: ProductCardData | null
  /** Learned areas/features, shown once ready. */
  learned?: { areas: number; features: number }
  team: TeamMember[]
  clients: Client[]
  demos: DemoSummary[]
  requestLink: string
  loading: boolean
  error: string | null
  onRetry: () => void
  onBack: () => void
  onEditUrl: () => void
  onCopyRequestLink: () => void
  onTestCall: () => void
  /** Admin override: book a demo manually (opens ScheduleModal). */
  onSchedule: () => void
  onAddMember: () => void
  onEditMember: (id: string) => void
  onAddClient: () => void
  onEditClient: (id: string) => void
  onOpenDemo: (id: string) => void
}

export function ProductDetailPage(p: ProductDetailPageProps) {
  if (p.loading) return <div className="mm-page"><LoadingRegion label="Loading product"><div className="mm-col" style={{ gap: 16 }}><Skeleton width={160} height={20} /><Skeleton height={120} radius={22} /><div className="mm-grid-2"><Skeleton height={260} radius={22} /><Skeleton height={260} radius={22} /></div></div></LoadingRegion></div>
  if (p.error) return <div className="mm-page"><ErrorState message={p.error} onRetry={p.onRetry} /></div>
  if (!p.product) return <div className="mm-page"><EmptyState icon={<AlertTriangle size={24} />} title="Product not found" body="It may have been deleted." action={<Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={p.onBack}>All products</Button>} /></div>
  const pr = p.product
  return (
    <div className="mm-page">
      <Button variant="ghost" size="sm" icon={<ArrowLeft size={14} />} onClick={p.onBack}>All products</Button>
      <header className="mm-pd__head">
        <span className="mm-pd__art"><LineArt tone={pr.tone} name={pr.name} logoUrl={pr.logoUrl} /></span>
        <div className="mm-grow" style={{ minWidth: 0 }}>
          <h1 className="mm-h1 mm-pd__name" title={pr.name}>{pr.name}</h1>
          <div className="mm-row mm-pd__url"><code className="mm-mono mm-truncate" title={pr.url}>{pr.url}</code><IconButton label="Change product URL" icon={<Pencil size={14} />} size="sm" plain onClick={p.onEditUrl} /></div>
          <div className="mm-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {pr.status === 'ready' && <Pill tone="done">Ready · {p.learned?.areas ?? 0} areas · {p.learned?.features ?? 0} features learned</Pill>}
            {pr.status === 'learning' && <Pill tone="live">Learning · {pr.learningProgress ?? 0}%</Pill>}
            {pr.status === 'failed' && <Pill tone="busy">MetaMate couldn't open this URL</Pill>}
          </div>
        </div>
        <Button variant="secondary" icon={<Play size={16} />} onClick={p.onTestCall} disabled={pr.status !== 'ready'}>Test call</Button>
      </header>

      <section className="mm-card mm-pd__auto">
        <Orb size={44} label="" />
        <div className="mm-grow"><h2 className="mm-pd__h">Demos book themselves</h2><p className="mm-caption">Clients request a demo, MetaMate offers times from this team's calendars and books it. During the call it pulls in whoever fits.</p></div>
        <div className="mm-pd__link"><code className="mm-mono mm-truncate" title={p.requestLink}>{p.requestLink}</code><Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={p.onCopyRequestLink}>Copy link</Button></div>
      </section>

      <div className="mm-grid-2" style={{ marginTop: 16 }}>
        <section className="mm-card mm-col">
          <div className="mm-row"><h2 className="mm-pd__h mm-grow">Team on call <span className="mm-fine">{p.team.length}</span></h2><Button size="sm" variant="secondary" icon={<UserPlus size={14} />} onClick={p.onAddMember}>Add</Button></div>
          {p.team.length ? <ul className="mm-plist2">{p.team.map((m) => (
            <li key={m.id}><button type="button" onClick={() => p.onEditMember(m.id)}><Avatar name={m.name} size={36} /><span className="mm-grow"><b className="mm-truncate" title={m.name}>{m.name}</b><span className="mm-truncate">{m.role} · {m.topics}</span></span><Pill tone={m.status}>{availabilityLabel[m.status]}</Pill></button></li>
          ))}</ul> : <EmptyState plain icon={<UserPlus size={22} />} title="No one on call" body="Add teammates so MetaMate can pull them into demos." />}
        </section>
        <section className="mm-card mm-col">
          <div className="mm-row"><h2 className="mm-pd__h mm-grow">Clients <span className="mm-fine">{p.clients.length}</span></h2><Button size="sm" variant="secondary" icon={<UserPlus size={14} />} onClick={p.onAddClient}>Add</Button></div>
          {p.clients.length ? <ul className="mm-plist2">{p.clients.map((c) => (
            <li key={c.id}><button type="button" onClick={() => p.onEditClient(c.id)}><Avatar name={c.name} size={36} /><span className="mm-grow"><b className="mm-truncate" title={c.name}>{c.name}</b><span className="mm-truncate" title={`${c.company} · ${c.email}`}>{c.company} · {c.email}</span></span><span className="mm-fine">{plural(c.demoCount, "demo")}</span></button></li>
          ))}</ul> : <EmptyState plain icon={<UserPlus size={22} />} title="No clients yet" body="Clients appear here when they request a demo, or add them yourself." />}
        </section>
      </div>

      <section style={{ marginTop: 16 }}>
        <div className="mm-row" style={{ marginBottom: 10 }}><h2 className="mm-pd__h mm-grow">Scheduled demos</h2><Button size="sm" variant="secondary" icon={<CalendarPlus size={14} />} onClick={p.onSchedule}>Book manually</Button></div>
        {p.demos.length ? (
          <Table caption="Scheduled demos" rows={p.demos} rowKey={(d) => d.id} onRowClick={(d) => p.onOpenDemo(d.id)} maxHeight={420} columns={[
            { key: 'w', header: 'When', render: (d) => <span className="mm-col" style={{ gap: 0 }}><b>{fmtDateTime(d.startsAt)}</b><span className="mm-fine">{d.durationMin} min</span></span> },
            { key: 'c', header: 'Client', render: (d) => <span className="mm-row" style={{ gap: 8, minWidth: 0 }}><Avatar name={d.client.name} size={28} /><span className="mm-truncate" title={d.client.name}>{d.client.name}</span></span> },
            { key: 'b', header: 'Booked by', render: (d) => d.bookedBy === 'agent' ? <span className="mm-row" style={{ gap: 6, color: 'var(--mm-accent-text)', fontWeight: 600 }}><Sparkles size={14} aria-hidden /> MetaMate</span> : <span>Admin</span> },
            { key: 's', header: 'Status', render: (d) => <Pill tone={d.status === 'done' ? 'done' : d.status === 'cancelled' || d.status === 'no-show' ? 'offline' : 'live'}>{({ scheduled: 'Scheduled', live: 'Live now', done: 'Done', cancelled: 'Cancelled', 'no-show': 'No-show' })[d.status]}</Pill> },
          ]} />
        ) : <EmptyState icon={<CalendarPlus size={22} />} title="No demos yet" body="Share the request link and MetaMate will book demos as requests come in." />}
      </section>
    </div>
  )
}
