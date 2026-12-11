import { Plus, Package, CalendarDays, Users, ArrowUpRight, AlertTriangle } from 'lucide-react'
import type { ProductCardData } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { LineArt } from '@/common/components/LineArt'
import { EmptyState } from '@/common/components/EmptyState'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { fmtDateTime, plural } from '@/common/lib/format'
import '@/admin/admin.css'

export interface ProductsPageProps {
  products: ProductCardData[]
  loading: boolean
  error: string | null
  onCreate: () => void
  onOpen: (id: string) => void
  onRetry: () => void
}

export function ProductsPage({ products, loading, error, onCreate, onOpen, onRetry }: ProductsPageProps) {
  return (
    <div className="mm-page">
      <div className="mm-page-head">
        <div className="mm-grow"><h1 className="mm-h1">Products</h1><p>Every product MetaMate can demo. Each has its own team, clients and schedule.</p></div>
        <Button icon={<Plus size={16} />} onClick={onCreate}>New product</Button>
      </div>
      {loading ? (
        <LoadingRegion label="Loading products"><div className="mm-grid-3">{[0, 1, 2].map((i) => <Skeleton key={i} height={320} radius={22} />)}</div></LoadingRegion>
      ) : error ? <ErrorState message={error} onRetry={onRetry} />
        : !products.length ? (
          <EmptyState icon={<Package size={24} />} title="No products yet" body="Add your first product. MetaMate opens it, learns the screens and is ready to demo it in a few minutes."
            action={<Button icon={<Plus size={16} />} onClick={onCreate}>Add a product</Button>} />
        ) : (
          <ul className="mm-grid-3 mm-plist" aria-label="Products">
            {products.map((p) => <li key={p.id}><ProductTile p={p} onOpen={onOpen} /></li>)}
            <li><button type="button" className="mm-ptile2 mm-ptile2--new" onClick={onCreate}><span className="mm-ptile2__plus" aria-hidden><Plus size={22} /></span><b>New product</b><span className="mm-caption">Add a product URL, team and clients</span></button></li>
          </ul>
        )}
    </div>
  )
}

function ProductTile({ p, onOpen }: { p: ProductCardData; onOpen: (id: string) => void }) {
  return (
    <button type="button" className={`mm-ptile2 mm-ptile2--${p.tone}`} onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
      <span className="mm-ptile2__art"><LineArt tone={p.tone} name={p.name} logoUrl={p.logoUrl} animated /></span>
      <span className="mm-ptile2__top">
        <span className="mm-grow"><b className="mm-ptile2__name" title={p.name}>{p.name}</b><span className="mm-ptile2__url mm-truncate" title={p.url}>{p.url}</span></span>
        <span className={`mm-ptile2__badge is-${p.status}`}>{p.status === 'ready' ? 'Ready' : p.status === 'learning' ? `Learning ${p.learningProgress ?? 0}%` : <><AlertTriangle size={12} aria-hidden /> Needs attention</>}</span>
      </span>
      {p.status === 'learning' && <span className="mm-ptile2__bar" role="progressbar" aria-valuenow={p.learningProgress ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Learning progress"><i style={{ width: `${p.learningProgress ?? 0}%` }} /></span>}
      <span className="mm-ptile2__foot">
        <span className="mm-ptile2__meta"><span><CalendarDays size={13} aria-hidden /> {p.nextDemoAt ? `Next · ${fmtDateTime(p.nextDemoAt)}` : 'No demos booked'}</span><span><Users size={13} aria-hidden /> {plural(p.teamCount, 'teammate')} · {plural(p.clientCount, 'client')}</span></span>
        <span className="mm-ptile2__go" aria-hidden><ArrowUpRight size={16} /></span>
      </span>
    </button>
  )
}
