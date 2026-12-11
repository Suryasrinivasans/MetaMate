import { useEffect, useState } from 'react'
import { useReducedMotion } from '@/common/hooks/useReducedMotion'

/** Animates (hook form below for SVG text)  a number from 0 to value (eases out). Shows the final value at once under reduced motion. */
export function useCountUp(value: number, duration = 1000, delay = 0): number {
  const reduced = useReducedMotion()
  const [v, setV] = useState(reduced ? value : 0)
  useEffect(() => {
    if (reduced) { setV(value); return }
    let raf = 0, t0 = 0
    const st = window.setTimeout(() => {
      const step = (t: number) => { if (!t0) t0 = t; const k = Math.min(1, (t - t0) / duration); setV(Math.round(value * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step) }
      raf = requestAnimationFrame(step)
    }, delay)
    return () => { window.clearTimeout(st); cancelAnimationFrame(raf) }
  }, [value, duration, delay, reduced])
  return v
}

export function CountUp({ value, duration = 1000, delay = 0 }: { value: number; duration?: number; delay?: number }) {
  const v = useCountUp(value, duration, delay)
  return <span aria-label={String(value)}><span aria-hidden>{v}</span></span>
}
