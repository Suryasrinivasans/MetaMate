import type { ReactNode } from 'react'

export interface Segment<V extends string> { value: V; label: string; icon?: ReactNode; count?: number }
export interface SegmentedControlProps<V extends string> { label: string; value: V; segments: Segment<V>[]; onChange: (v: V) => void }

export function SegmentedControl<V extends string>({ label, value, segments, onChange }: SegmentedControlProps<V>) {
  return (
    <div className="mm-seg" role="tablist" aria-label={label}>
      {segments.map((s) => (
        <button key={s.value} role="tab" aria-selected={s.value === value} onClick={() => onChange(s.value)}>
          {s.icon}{s.label}{s.count !== undefined && <span className="mm-fine">{s.count}</span>}
        </button>
      ))}
    </div>
  )
}
