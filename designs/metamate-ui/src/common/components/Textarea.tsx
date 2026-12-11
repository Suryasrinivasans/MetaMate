import { useId } from 'react'
import type { ReactNode, TextareaHTMLAttributes } from 'react'

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: ReactNode
  hint?: ReactNode
  error?: string | null
}

export function Textarea({ label, hint, error, className = '', ...rest }: TextareaProps) {
  const id = useId()
  const descId = `${id}-desc`
  return (
    <div className={`mm-field ${className}`}>
      <label htmlFor={id} className="mm-label">{label}</label>
      <textarea id={id} className="mm-textarea" aria-invalid={error ? true : undefined} aria-describedby={hint || error ? descId : undefined} {...rest} />
      {error ? <span id={descId} className="mm-field__error">{error}</span> : hint ? <span id={descId} className="mm-field__hint">{hint}</span> : null}
    </div>
  )
}
