import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  /** Visually hide the label (it is still read by screen readers). */
  hideLabel?: boolean
}

export function Input({ label, hint, error, hideLabel, className = '', ...rest }: InputProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  return (
    <div className={`mm-field ${className}`}>
      <label htmlFor={id} className={hideLabel ? 'mm-sr-only' : 'mm-label'}>{label}</label>
      <input id={id} className="mm-input" aria-invalid={error ? true : undefined} aria-describedby={[hintId, errId].filter(Boolean).join(' ') || undefined} {...rest} />
      {error ? <span id={errId} className="mm-field__error">{error}</span> : hint ? <span id={hintId} className="mm-field__hint">{hint}</span> : null}
    </div>
  )
}
