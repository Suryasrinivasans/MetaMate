import type { ReactNode } from 'react'

export type PillTone = 'available' | 'busy' | 'offline' | 'live' | 'done' | 'neutral' | 'ai' | 'soon'

export interface PillProps { tone: PillTone; children: ReactNode; dot?: boolean; icon?: ReactNode }

/** Status / availability badge. Colour always comes with text, never colour alone. */
export function Pill({ tone, children, dot = true, icon }: PillProps) {
  return <span className={`mm-pill mm-pill--${tone}`}>{icon ?? (dot && <i aria-hidden />)}{children}</span>
}

export const availabilityLabel = { available: 'Available', busy: 'In a meeting', offline: 'Offline' } as const
