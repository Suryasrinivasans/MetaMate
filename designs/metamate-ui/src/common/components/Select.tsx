import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption<V extends string> { value: V; label: string; icon?: ReactNode }

export interface SelectProps<V extends string> {
  label: string
  hideLabel?: boolean
  value: V
  options: SelectOption<V>[]
  onChange: (value: V) => void
  disabled?: boolean
}

/** Accessible custom listbox: keyboard (arrows, Home/End, Enter, Esc), click outside to close. */
export function Select<V extends string>({ label, hideLabel, value, options, onChange, disabled }: SelectProps<V>) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(Math.max(0, options.findIndex((o) => o.value === value)))
  const wrap = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  const choose = (i: number) => { const o = options[i]; if (o) { onChange(o.value); setOpen(false) } }
  const onKey = (e: KeyboardEvent) => {
    if (disabled) return
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setOpen(true); return }
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0) }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active) }
    else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false)
  }

  return (
    <div className="mm-field">
      <span id={`${id}-lbl`} className={hideLabel ? 'mm-sr-only' : 'mm-label'}>{label}</span>
      <div className="mm-select" ref={wrap}>
        <button type="button" className="mm-select__btn" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-lbl ${id}-val`}
          aria-controls={`${id}-list`} aria-activedescendant={open ? `${id}-o${active}` : undefined} disabled={disabled}
          onClick={() => setOpen((o) => !o)} onKeyDown={onKey}>
          {current?.icon}
          <span id={`${id}-val`} className="mm-grow mm-truncate">{current?.label ?? 'Select…'}</span>
          <ChevronDown size={16} aria-hidden />
        </button>
        {open && (
          <ul id={`${id}-list`} role="listbox" className="mm-select__menu" aria-labelledby={`${id}-lbl`}>
            {options.map((o, i) => (
              <li key={o.value} id={`${id}-o${i}`} role="option" aria-selected={o.value === value} data-active={i === active}
                className="mm-select__opt" onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(i) }}>
                {o.icon}<span className="mm-grow">{o.label}</span>{o.value === value && <Check size={15} aria-hidden />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
