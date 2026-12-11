import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

export type ButtonVariant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  loading?: boolean
  icon?: ReactNode
}

export function Button({ variant = 'primary', size = 'md', block, loading, icon, children, className = '', disabled, ...rest }: ButtonProps) {
  const cls = ['mm-btn', `mm-btn--${variant}`, size !== 'md' && `mm-btn--${size}`, block && 'mm-btn--block', className].filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="mm-spin" size={16} aria-hidden /> : icon}
      {children}
    </button>
  )
}
