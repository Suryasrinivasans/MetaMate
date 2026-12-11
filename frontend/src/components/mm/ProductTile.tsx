import { Link } from 'react-router'
import type { Product } from '@metamate/shared'
import { initials } from './Orb'

/** Tone derived from the id (no stored colour), so a product always gets the same tile. */
const tone = (id: string) => ([...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 2 === 0 ? 't1' : 't2')

const LEARNING: Record<Product['learningStatus'], string> = {
  NOT_STARTED: 'Not learned yet',
  LEARNING: 'Learning…',
  COMPLETED: 'Ready to demo',
  FAILED: 'Learning failed',
}

export function learningLabel(status: Product['learningStatus']): string {
  return LEARNING[status]
}

export default function ProductTile({ product }: { product: Product }) {
  const host = product.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  return (
    <Link to={`/admin/products/${product.id}`} className={`tile ${tone(product.id)} mm-ptile`} aria-label={`${product.name}: ${LEARNING[product.learningStatus]}`}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span className="tpill">{LEARNING[product.learningStatus]}</span>
        <span className="tico" aria-hidden="true">
          ↗
        </span>
      </div>
      <div className="mm-ptile-mono" aria-hidden="true">
        {initials(product.name)}
      </div>
      <div>
        <div className="t17s" style={{ fontSize: 20 }}>
          {product.name}
        </div>
        <div className="fine">{host}</div>
      </div>
    </Link>
  )
}
