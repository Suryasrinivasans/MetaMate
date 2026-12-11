import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import type { AvailabilityStatus } from '@metamate/shared'

/* Reusable MetaMate primitives built on the prototype's class names (styles/prototype.css). */

export type PillTone = 'ok' | 'warn' | 'off' | 'blue' | 'bad'

export function Pill({ tone, children, dot = true }: { tone: PillTone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`pill ${tone}`}>
      {dot && <i aria-hidden="true" />}
      {children}
    </span>
  )
}

const AVAILABILITY: Record<AvailabilityStatus, [PillTone, string]> = {
  AVAILABLE: ['ok', 'Available'],
  BUSY: ['warn', 'In a meeting'],
  OFFLINE: ['off', 'Offline'],
}

export function AvailabilityPill({ status }: { status: AvailabilityStatus }) {
  const [tone, label] = AVAILABILITY[status]
  return <Pill tone={tone}>{label}</Pill>
}

export const availabilityLabel = (status: AvailabilityStatus): string => AVAILABILITY[status][1]

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: ReadonlyArray<{ value: T; label: ReactNode; disabled?: boolean; title?: string }>
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? 'on' : ''}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor?: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? (
        <span className="mm-field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="fine mut">{hint}</span>
      ) : null}
    </div>
  )
}

export function Spinner({ label = 'Loading…', size = 18 }: { label?: string; size?: number }) {
  return (
    <span className="mm-spinner" role="status">
      <Loader2 size={size} className="mm-spin" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export function PageLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="mm-center">
      <Spinner label={label} />
    </div>
  )
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mm-empty">
      {icon && <div className="mm-empty-ic">{icon}</div>}
      <div className="t17s">{title}</div>
      {children && <p className="cap mut">{children}</p>}
      {action}
    </div>
  )
}

export function ErrorNote({ title = 'Something went wrong', message, action }: { title?: string; message: string; action?: ReactNode }) {
  return (
    <div className="mm-error" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <div>
        <div className="t17s">{title}</div>
        <p className="cap">{message}</p>
        {action}
      </div>
    </div>
  )
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mm-pagehead">
      <div>
        <h1 className="h1">{title}</h1>
        {sub && <p className="mut mm-sub">{sub}</p>}
      </div>
      {actions && <div className="mm-pagehead-actions">{actions}</div>}
    </div>
  )
}

/** Accessible modal (Radix Dialog) styled as the prototype's .overlay + .sheet.form. */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  icon,
  children,
  wide = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  icon?: ReactNode
  children: ReactNode
  wide?: boolean
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay mm-overlay">
          <Dialog.Content className={'sheet form mm-sheet' + (wide ? ' mm-sheet-wide' : '')}>
            <div className="mm-sheet-head">
              {icon}
              <div className="mm-sheet-titles">
                <Dialog.Title className="h3">{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className="cap mut">{description}</Dialog.Description>
                ) : (
                  <Dialog.Description className="sr-only">{title}</Dialog.Description>
                )}
              </div>
              <Dialog.Close className="mm-sheet-x" aria-label="Close">
                <X size={18} />
              </Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/* ---------- Toasts (bottom-centre pill; auto-dismiss; announced politely) ---------- */

type ToastFn = (message: string, ms?: number) => void
const ToastContext = createContext<ToastFn>(() => undefined)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback<ToastFn>((text, ms = 3200) => {
    window.clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(null), ms)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="sr-only">
        {message}
      </div>
      {message && <div className="toast">{message}</div>}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastFn {
  return useContext(ToastContext)
}
