import { Search, UserPlus, Users, Building2 } from 'lucide-react'
import type { Client, TeamMember } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { Avatar } from '@/common/components/Avatar'
import { Pill, availabilityLabel } from '@/common/components/Pill'
import { Select } from '@/common/components/Select'
import { SegmentedControl } from '@/common/components/SegmentedControl'
import { Table } from '@/common/components/Table'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import '@/admin/admin.css'

export type PeopleTab = 'team' | 'clients'

export interface PeoplePageProps {
  tab: PeopleTab
  onTabChange: (t: PeopleTab) => void
  members: TeamMember[]
  clients: Client[]
  products: { id: string; name: string }[]
  /** '' = all products */
  productFilter: string
  onProductFilterChange: (id: string) => void
  search: string
  onSearchChange: (q: string) => void
  loading: boolean
  error: string | null
  onRetry: () => void
  onAddMember: () => void
  onEditMember: (id: string) => void
  onAddClient: () => void
  onEditClient: (id: string) => void
}

export function PeoplePage(p: PeoplePageProps) {
  const q = p.search.trim().toLowerCase()
  const name = (id: string) => p.products.find((x) => x.id === id)?.name ?? id
  const members = p.members.filter((m) => (!p.productFilter || m.productIds.includes(p.productFilter)) && (!q || `${m.name} ${m.email} ${m.role}`.toLowerCase().includes(q)))
  const clients = p.clients.filter((c) => !q || `${c.name} ${c.email} ${c.company}`.toLowerCase().includes(q))
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">People</h1><p>Your support team MetaMate can pull into demos, and the clients who book them.</p></div>
        {p.tab === 'team' ? <Button icon={<UserPlus size={16} />} onClick={p.onAddMember}>Add teammate</Button> : <Button icon={<UserPlus size={16} />} onClick={p.onAddClient}>Add client</Button>}
      </div>
      <div className="mm-row mm-people__bar">
        <SegmentedControl label="People" value={p.tab} onChange={p.onTabChange} segments={[{ value: 'team', label: 'Team', icon: <Users size={14} aria-hidden />, count: p.loading ? undefined : p.members.length }, { value: 'clients', label: 'Clients', icon: <Building2 size={14} aria-hidden />, count: p.loading ? undefined : p.clients.length }]} />
        <span className="mm-grow" />
        <div className="mm-people__search"><Search size={16} aria-hidden /><label className="mm-sr-only" htmlFor="mm-people-q">Search people</label><input id="mm-people-q" className="mm-input" placeholder={p.tab === 'team' ? 'Search teammates' : 'Search clients'} value={p.search} onChange={(e) => p.onSearchChange(e.target.value)} /></div>
        {p.tab === 'team' && <div style={{ width: 220 }}><Select label="Filter by product" hideLabel value={p.productFilter} onChange={p.onProductFilterChange} options={[{ value: '', label: 'All products' }, ...p.products.map((x) => ({ value: x.id, label: x.name }))]} /></div>}
      </div>
      {p.loading ? <LoadingRegion label="Loading people"><div className="mm-col">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={52} />)}</div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : p.tab === 'team' ? (
          !members.length ? <EmptyState icon={<Users size={24} />} title={q || p.productFilter ? 'No teammates match' : 'No teammates yet'} body={q || p.productFilter ? 'Try another search or product.' : 'Add the specialists MetaMate can pull into demos: sales, product, pricing and ops.'} action={!q && !p.productFilter ? <Button icon={<UserPlus size={16} />} onClick={p.onAddMember}>Add teammate</Button> : undefined} />
            : <Table caption="Team" maxHeight={600} rows={members} rowKey={(m) => m.id} onRowClick={(m) => p.onEditMember(m.id)} columns={[
                { key: 'n', header: 'Name', render: (m) => <span className="mm-row" style={{ gap: 10, minWidth: 0 }}><Avatar name={m.name} size={32} /><span className="mm-col" style={{ gap: 0, minWidth: 0 }}><b className="mm-truncate" title={m.name}>{m.name}</b><span className="mm-fine mm-truncate" title={m.email}>{m.email}</span></span></span> },
                { key: 'r', header: 'Role', render: (m) => <span className="mm-truncate" title={m.role} style={{ display: 'block' }}>{m.role}</span> },
                { key: 't', header: 'Topics', render: (m) => <span className="mm-caption mm-truncate" title={m.topics} style={{ display: 'block' }}>{m.topics}</span> },
                { key: 'p', header: 'Products', render: (m) => <span className="mm-caption mm-truncate" style={{ display: 'block' }} title={m.productIds.map(name).join(', ')}>{m.productIds.map(name).join(', ')}</span> },
                { key: 's', header: 'Status', render: (m) => <Pill tone={m.status}>{availabilityLabel[m.status]}</Pill> },
              ]} />
        ) : (
          !clients.length ? <EmptyState icon={<Building2 size={24} />} title={q ? 'No clients match' : 'No clients yet'} body={q ? 'Try another search.' : 'Clients appear here when they request a demo. You can also add them by email.'} action={!q ? <Button icon={<UserPlus size={16} />} onClick={p.onAddClient}>Add client</Button> : undefined} />
            : <Table caption="Clients" maxHeight={600} rows={clients} rowKey={(c) => c.id} onRowClick={(c) => p.onEditClient(c.id)} columns={[
                { key: 'n', header: 'Name', render: (c) => <span className="mm-row" style={{ gap: 10, minWidth: 0 }}><Avatar name={c.name} size={32} /><b className="mm-truncate" title={c.name}>{c.name}</b></span> },
                { key: 'c', header: 'Company', render: (c) => <span className="mm-truncate" title={c.company} style={{ display: 'block' }}>{c.company}</span> },
                { key: 'e', header: 'Email', render: (c) => <span className="mm-caption mm-truncate" title={c.email} style={{ display: 'block' }}>{c.email}</span> },
                { key: 'd', header: 'Demos', align: 'right', render: (c) => c.demoCount },
              ]} />
        )}
    </div>
  )
}
