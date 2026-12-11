import { useMemo } from 'react'
import { getOrbSprite, ORB_FRAMES } from '@/common/lib/orb-sprite'
import type { OrbVariant } from '@/common/lib/orb-sprite'
import { useReducedMotion } from '@/common/hooks/useReducedMotion'

export type OrbState = 'idle' | 'speaking' | 'listening' | 'thinking'

export interface OrbProps {
  size?: number
  state?: OrbState
  variant?: OrbVariant
  /** Show the bot face (two white eyes). Eyes blink unless reduced motion is on. */
  face?: boolean
  /** Accessible name; pass '' when the orb is decorative next to a visible label. */
  label?: string
}

/** MetaMate's face: the glass orb. Orange = AI; green variant = success. */
export function Orb({ size = 40, state = 'idle', variant = 'orange', face, label = 'MetaMate' }: OrbProps) {
  const reduced = useReducedMotion()
  const px = size > 96 ? 240 : 144
  const sprite = useMemo(() => (typeof document === 'undefined' ? '' : getOrbSprite(variant, px)), [variant, px])
  const speed = state === 'speaking' || state === 'thinking' ? '2.6s' : state === 'listening' ? '4.5s' : '7s'
  return (
    <span className={`mm-orb mm-orb--${variant} mm-orb--${state}`} style={{ width: size, height: size }}
      role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
      {sprite ? (
        <span className="mm-orb__sprite" style={{
          backgroundImage: `url(${sprite})`, backgroundSize: `${size * ORB_FRAMES}px ${size}px`,
          ['--mm-orb-size' as string]: `${size}px`, animationDuration: speed, animationPlayState: reduced ? 'paused' : 'running',
        }} />
      ) : <span className="mm-orb__fallback" />}
      {face && <span className="mm-orb__face" aria-hidden><i /><i /></span>}
    </span>
  )
}
