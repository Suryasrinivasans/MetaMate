import type { ReactNode } from 'react'
import { MonitorPlay, Pause, WifiOff } from 'lucide-react'

export type ScreenState = 'loading' | 'live' | 'paused' | 'unavailable'

export interface ProductScreenProps {
  /** The shared-browser video (e.g. a LiveKit <VideoTrack/>). Rendered edge to edge. */
  video?: ReactNode
  state: ScreenState
  productUrl: string
  /** Who is driving the screen, shown in the bar. */
  driver: string
  /** Overlays (captions, banners, full-screen controls) are passed in by the page. */
  children?: ReactNode
  fullscreen?: boolean
  fullscreenToggle?: ReactNode
}

/** The shared product browser: address bar + video area. */
export function ProductScreen({ video, state, productUrl, driver, children, fullscreen, fullscreenToggle }: ProductScreenProps) {
  return (
    <section className={`mm-screen ${fullscreen ? 'mm-screen--fs' : ''}`} aria-label="Shared product screen">
      {!fullscreen && (
        <div className="mm-screen__bar">
          <span className="mm-screen__dots" aria-hidden><i /><i /><i /></span>
          <span className="mm-screen__url mm-truncate mm-mono" title={productUrl}>{productUrl}</span>
          <span className="mm-screen__drv">{state === 'paused' ? <><Pause size={13} aria-hidden /> Paused</> : <><span className="mm-rec" aria-hidden />{driver}</>}</span>
          {fullscreenToggle}
        </div>
      )}
      <div className="mm-screen__view">
        {state === 'live' || state === 'paused' ? video : (
          <div className="mm-screen__placeholder">
            {state === 'loading' ? <><MonitorPlay size={28} aria-hidden /><span>Opening the product…</span></> : <><WifiOff size={28} aria-hidden /><span>The product screen isn't available right now</span></>}
          </div>
        )}
        {children}
      </div>
    </section>
  )
}
