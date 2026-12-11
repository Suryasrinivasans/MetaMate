import { CheckCircle2, AlertCircle, Info } from 'lucide-react'

export type ToastTone = 'info' | 'success' | 'error'
export interface ToastProps { message: string | null; tone?: ToastTone }

/** Presentational toast. The app decides when to show/hide it (no internal timer). */
export function Toast({ message, tone = 'info' }: ToastProps) {
  if (!message) return null
  const Ic = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info
  return (
    <div className={`mm-toast mm-toast--${tone}`} role={tone === 'error' ? 'alert' : 'status'} aria-live="polite">
      <Ic size={18} className="mm-toast__ic" aria-hidden />{message}
    </div>
  )
}
