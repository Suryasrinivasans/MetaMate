import type { KeyboardEvent, ReactNode } from 'react'

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  width?: string
  align?: 'left' | 'right'
}

export interface TableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  onRowClick?: (row: T) => void
  /** Caption for screen readers. */
  caption: string
  /** Optional max height; the header stays sticky while rows scroll (50+ rows). */
  maxHeight?: number
}

export function Table<T>({ columns, rows, rowKey, onRowClick, caption, maxHeight }: TableProps<T>) {
  const onKey = (e: KeyboardEvent, r: T) => { if (onRowClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(r) } }
  return (
    <div className="mm-table-wrap">
      <div className="mm-table-scroll" style={maxHeight ? ({ '--mm-table-max': `${maxHeight}px` } as React.CSSProperties) : undefined}>
        <table className="mm-table">
          <caption className="mm-sr-only">{caption}</caption>
          <thead><tr>{columns.map((c) => <th key={c.key} scope="col" style={{ width: c.width, textAlign: c.align }}>{c.header}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} data-clickable={onRowClick ? 'true' : undefined} tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={(e) => onKey(e, r)}>
                {columns.map((c) => <td key={c.key} style={{ textAlign: c.align }}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
