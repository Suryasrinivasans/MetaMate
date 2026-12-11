import { useCountUp } from '@/admin/analytics/components/CountUp'

export interface GaugeProps { /** 0 to 100 */ value: number; label: string }

/** Glossy semicircle gauge (accent dome, tick sweep, white progress arc). */
export function Gauge({ value, label }: GaugeProps) {
  const shown = useCountUp(value, 1400)
  const W = 400, cx = 200, cy = 208, N = 46
  const P = (deg: number, r: number) => { const a = Math.PI - (deg * Math.PI) / 180; return [cx + r * Math.cos(a), cy - r * Math.sin(a)] }
  const fill = Math.round((value / 100) * N)
  const end = P(Math.max(1, value) * 1.8, 104)
  return (
    <svg viewBox={`0 0 ${W} 232`} className="mm-gauge" role="img" aria-label={`${label}: ${value}%`}>
      <defs>
        <radialGradient id="mm-g-dome" cx=".5" cy="1" r="1"><stop offset="0" className="mm-g-s0" /><stop offset=".22" className="mm-g-s1" /><stop offset=".55" className="mm-g-s2" /><stop offset=".85" className="mm-g-s3" /><stop offset="1" className="mm-g-s4" /></radialGradient>
        <linearGradient id="mm-g-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--mm-on-dark)' }} stopOpacity=".55" /><stop offset=".6" style={{ stopColor: 'var(--mm-on-dark)' }} stopOpacity=".06" /><stop offset="1" style={{ stopColor: 'var(--mm-on-dark)' }} stopOpacity="0" /></linearGradient>
        <clipPath id="mm-g-clip"><path d={`M ${cx - 128} ${cy} A 128 128 0 0 1 ${cx + 128} ${cy} Z`} /></clipPath>
        <filter id="mm-g-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      {Array.from({ length: N + 1 }, (_, k) => { const [x1, y1] = P((k * 180) / N, 168); const [x2, y2] = P((k * 180) / N, 194); return <line key={k} className={`mm-gauge__tick ${k <= fill ? 'is-lit' : ''}`} style={{ ['--i' as string]: k }} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="3.4" strokeLinecap="round" /> })}
      <path d={`M ${cx - 128} ${cy} A 128 128 0 0 1 ${cx + 128} ${cy} Z`} fill="url(#mm-g-dome)" />
      <g clipPath="url(#mm-g-clip)"><ellipse cx={cx} cy={cy - 96} rx="104" ry="44" fill="url(#mm-g-gloss)" /></g>
      <path d={`M ${cx - 127} ${cy} A 127 127 0 0 1 ${cx + 127} ${cy}`} fill="none" style={{ stroke: 'var(--mm-on-dark)' }} strokeOpacity=".45" strokeWidth="1.2" />
      <path d={`M ${cx - 104} ${cy} A 104 104 0 0 1 ${cx + 104} ${cy}`} fill="none" style={{ stroke: 'var(--mm-on-dark)' }} strokeOpacity=".18" strokeWidth="7" strokeLinecap="round" />
      <path className="mm-gauge__arc" pathLength={100} d={`M ${cx - 104} ${cy} A 104 104 0 0 1 ${end[0]} ${end[1]}`} fill="none" style={{ stroke: 'var(--mm-on-dark)' }} strokeOpacity=".55" strokeWidth="9" strokeLinecap="round" filter="url(#mm-g-glow)" />
      <path className="mm-gauge__arc" pathLength={100} d={`M ${cx - 104} ${cy} A 104 104 0 0 1 ${end[0]} ${end[1]}`} fill="none" style={{ stroke: 'var(--mm-on-dark)' }} strokeWidth="7" strokeLinecap="round" />
      <circle cx={end[0]} cy={end[1]} r="6.5" style={{ fill: 'var(--mm-on-dark)' }} className="mm-gauge__knob" />
      <text x={cx} y={cy - 36} textAnchor="middle" className="mm-gauge__num">{shown}<tspan dx="2" fontSize="22">%</tspan></text>
      <text x={cx} y={cy - 14} textAnchor="middle" className="mm-gauge__lab">{label.toUpperCase()}</text>
    </svg>
  )
}
