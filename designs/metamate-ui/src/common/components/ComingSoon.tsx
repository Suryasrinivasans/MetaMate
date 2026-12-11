import type { ReactNode } from 'react'
import { Pill } from '@/common/components/Pill'

export interface ComingSoonProps { children: ReactNode; label?: string; inline?: boolean }

/** Disabled wrapper for features that don't exist yet. Content is inert and labelled. */
export function ComingSoon({ children, label = 'Coming soon', inline }: ComingSoonProps) {
  return (
    <div className="mm-soon" style={{ display: inline ? 'inline-flex' : 'block', alignItems: 'center', gap: 8 }}>
      <div aria-disabled="true" inert>{children}</div>
      <Pill tone="soon" dot={false}>{label}</Pill>
    </div>
  )
}
