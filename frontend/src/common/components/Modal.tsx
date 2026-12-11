import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from '@/common/components/IconButton'

export interface ModalProps {
  open: boolean
  title: ReactNode
  description?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
}

/** Dialog with focus trap, Esc to close and focus return. */
export function Modal({ open, title, description, onClose, children, footer, size = 'md' }: ModalProps) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const first = box.current?.querySelector<HTMLElement>('input,textarea,button:not([aria-label="Close"]),[tabindex="0"]')
    ;(first ?? box.current)?.focus()
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !box.current) return
      const f = Array.from(box.current.querySelectorAll<HTMLElement>('a,button:not(:disabled),input:not(:disabled),textarea,[tabindex="0"]'))
      if (!f.length) return
      const a = f[0], z = f[f.length - 1]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus() }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="mm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={`mm-modal ${size === 'lg' ? 'mm-modal--lg' : ''}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={description ? `${id}-d` : undefined} tabIndex={-1}>
        <div className="mm-modal__head">
          <div className="mm-grow">
            <h2 id={`${id}-t`} className="mm-h3">{title}</h2>
            {description && <p id={`${id}-d`} className="mm-caption" style={{ margin: '4px 0 0' }}>{description}</p>}
          </div>
          <IconButton label="Close" icon={<X size={18} />} size="sm" plain onClick={onClose} />
        </div>
        <div className="mm-modal__body">{children}</div>
        {footer && <div className="mm-modal__foot">{footer}</div>}
      </div>
    </div>
  )
}
