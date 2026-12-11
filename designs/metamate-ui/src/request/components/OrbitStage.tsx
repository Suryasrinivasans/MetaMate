import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { Orb } from '@/common/components/Orb'

export const AGENT_STEPS = ['Read request', 'Match product', 'Check calendars', 'Offer times', 'Book & invite'] as const

export interface OrbitStageProps {
  /** Index of the step in progress (0 to 4). -1 = idle. 5 = all done. */
  activeStep: number
  busy: boolean
  done: boolean
}

/** The glass orb with the five agent steps orbiting on a ring. Scales to fill its container. */
export function OrbitStage({ activeStep, busy, done }: OrbitStageProps) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setScale(Math.max(0.34, Math.min(1.25, e.contentRect.height / 420, e.contentRect.width / 440))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const S = 360, cx = S / 2, R = 128, LR = 172
  const ang = (i: number) => ((-90 + i * 72) * Math.PI) / 180
  const frac = done ? 1 : Math.max(0, Math.min(activeStep, 5)) / 5
  const circ = 2 * Math.PI * R
  const st = (i: number) => (done || i < activeStep ? 'is-done' : i === activeStep ? 'is-active' : '')
  return (
    <div ref={box} className={`mm-orbit ${busy ? 'is-busy' : ''} ${done ? 'is-done' : ''} ${scale < 0.62 ? 'is-tiny' : ''}`}>
      <ol className="mm-sr-only" aria-label="Scheduling progress">
        {AGENT_STEPS.map((s, i) => <li key={s}>{s}: {done || i < activeStep ? 'done' : i === activeStep ? 'in progress' : 'waiting'}</li>)}
      </ol>
      <div className="mm-orbit__scale" style={{ transform: `scale(${scale})` }} aria-hidden>
        <div className="mm-orbit__rot">
          <svg viewBox={`0 0 ${S} ${S}`} className="mm-orbit__ring">
            <circle cx={cx} cy={cx} r={R} className="mm-orbit__track" />
            <circle cx={cx} cy={cx} r={R} className="mm-orbit__arc" style={{ strokeDasharray: circ, strokeDashoffset: circ * (1 - frac) }} transform={`rotate(-90 ${cx} ${cx})`} />
            {AGENT_STEPS.map((s, i) => <circle key={s} cx={cx + R * Math.cos(ang(i))} cy={cx + R * Math.sin(ang(i))} r={st(i) === 'is-active' ? 4.5 : st(i) ? 3.5 : 2.5} className={`mm-orbit__dot ${st(i)}`} />)}
          </svg>
          {AGENT_STEPS.map((s, i) => (
            <div key={s} className={`mm-orbit__lab ${st(i)}`} style={{ left: `calc(50% + ${LR * Math.cos(ang(i))}px)`, top: `calc(50% + ${LR * Math.sin(ang(i))}px)` }}>
              <div className="mm-orbit__lin"><b>0{i + 1}</b><span>{s}</span></div>
            </div>
          ))}
        </div>
        <div className="mm-orbit__core">
          <span className="mm-orbit__layer"><Orb size={196} label="" state={busy ? 'thinking' : 'idle'} /></span>
          <span className="mm-orbit__layer mm-orbit__layer--green"><Orb size={196} variant="green" label="" /></span>
          <span className="mm-orbit__check"><Check size={44} /></span>
        </div>
      </div>
    </div>
  )
}
