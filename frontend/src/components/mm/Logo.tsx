/** MetaMate logo: the single-stroke handwritten "M" (designs/MetaMate-Design-System.md §2). */
const LOGO_D =
  'M340.5 482.8L425 320C437 297 448 287 462 288C474 290 471 312 473 335L477 425C479 446 494 454 505 440L567 320C583 293 590 285 596 286C609 287 612 300 613 314L615 380C617 400 628 404 645 400L683 388'

export function Logo({ size = 28, tile = true, color = '#ea2804' }: { size?: number; tile?: boolean; color?: string }) {
  if (tile) {
    return (
      <svg className="mmlogo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="MetaMate">
        <rect width="64" height="64" rx="18" fill={color} />
        <g transform="translate(32 33) scale(.118) translate(-512 -384.5)">
          <path d={LOGO_D} fill="none" stroke="#fff" strokeWidth="60.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    )
  }
  return (
    <svg className="mmlogo" width={(size * 428) / 280} height={size} viewBox="298 244 428 280" fill="none" role="img" aria-label="MetaMate">
      <path d={LOGO_D} stroke={color} strokeWidth="60.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Brand() {
  return (
    <div className="brand">
      <Logo size={28} /> MetaMate
    </div>
  )
}
