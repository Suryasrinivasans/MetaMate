const DOTS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
}

/** Dot-matrix digits for the gradient metric tiles. Decorative; pair with a visible label. */
export function DotNumber({ value, dot = 10 }: { value: number; dot?: number }) {
  const ch = String(value).padStart(2, '0').split('')
  const W = ch.length * 6 - 1
  return (
    <svg width={W * dot} height={7 * dot} viewBox={`0 0 ${W} 7`} role="img" aria-label={String(value)} className="mm-dotnum">
      {ch.map((d, k) => (DOTS[d] ?? DOTS['0']).map((row, y) => row.split('').map((b, x) => (
        <rect key={`${k}-${x}-${y}`} x={k * 6 + x + 0.1} y={y + 0.1} width=".8" height=".8" rx=".2" style={{ fill: 'var(--mm-on-dark)' }} opacity={b === '1' ? 1 : 0.1} />
      ))))}
    </svg>
  )
}
