/** MetaMate brand mark: white handwritten M on the accent tile. */
export const LOGO_PATH = 'M340.5 482.8L425 320C437 297 448 287 462 288C474 290 471 312 473 335L477 425C479 446 494 454 505 440L567 320C583 293 590 285 596 286C609 287 612 300 613 314L615 380C617 400 628 404 645 400L683 388'

export interface LogoProps { size?: number; withWordmark?: boolean }

export function Logo({ size = 28, withWordmark = true }: LogoProps) {
  return (
    <span className="mm-row" style={{ gap: 8 }}>
      <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="MetaMate">
        <rect width="64" height="64" rx="18" style={{ fill: 'var(--mm-accent)' }} />
        <g transform="translate(32 33) scale(.118) translate(-512 -384.5)">
          <path d={LOGO_PATH} fill="none" style={{ stroke: 'var(--mm-on-dark)' }} strokeWidth="60.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
      {withWordmark && <span className="mm-display" style={{ fontWeight: 700, fontSize: 18 }}>MetaMate</span>}
    </span>
  )
}
