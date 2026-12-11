import { Users } from 'lucide-react'
import type { TeamMember } from '@/common/lib/types'
import { Avatar } from '@/common/components/Avatar'
import { Pill, availabilityLabel } from '@/common/components/Pill'
import { Select } from '@/common/components/Select'
import { Table } from '@/common/components/Table'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import '@/support/support.css'

export interface SupportTeamPageProps {
  members: TeamMember[]
  products: { id: string; name: string }[]
  /** '' = all products */
  productFilter: string
  onProductFilterChange: (id: string) => void
  currentUserId: string
  loading: boolean
  error: string | null
  onRetry: () => void
}

/** Read-only roster for Support. Statuses can't be changed here (you change your own on the dashboard). */
export function SupportTeamPage(p: SupportTeamPageProps) {
  const rows = p.productFilter ? p.members.filter((m) => m.productIds.includes(p.productFilter)) : p.members
  const name = (id: string) => p.products.find((x) => x.id === id)?.name ?? id
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">Team</h1><p>Who MetaMate can pull into a demo, and whether they're free right now.</p></div>
        <div style={{ width: 240 }}>
          <Select label="Filter by product" hideLabel value={p.productFilter} onChange={p.onProductFilterChange} options={[{ value: '', label: 'All products' }, ...p.products.map((x) => ({ value: x.id, label: x.name }))]} />
        </div>
      </div>
      {p.loading ? <LoadingRegion label="Loading team"><div className="mm-col">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}</div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : !rows.length ? <EmptyState icon={<Users size={24} />} title="No one on this product yet" body="Your admin adds teammates to products." />
        : <Table caption="Support team" maxHeight={620} rows={rows} rowKey={(m) => m.id} columns={[
            { key: 'n', header: 'Name', render: (m) => <span className="mm-row" style={{ gap: 10, minWidth: 0 }}><Avatar name={m.name} size={32} /><span className="mm-col" style={{ gap: 0, minWidth: 0 }}><b className="mm-truncate" title={m.name}>{m.name}{m.id === p.currentUserId && <span className="mm-fine"> (you)</span>}</b><span className="mm-fine mm-truncate" title={m.email}>{m.email}</span></span></span> },
            { key: 'r', header: 'Role', render: (m) => <span className="mm-truncate" title={m.role}>{m.role}</span> },
            { key: 't', header: 'Topics', render: (m) => <span className="mm-caption mm-truncate" title={m.topics}>{m.topics}</span> },
            { key: 'p', header: 'Products', render: (m) => <span className="mm-caption mm-truncate" title={m.productIds.map(name).join(', ')}>{m.productIds.map(name).join(', ')}</span> },
            { key: 's', header: 'Status', render: (m) => <Pill tone={m.status}>{availabilityLabel[m.status]}</Pill> },
          ]} />}
    </div>
  )
}
