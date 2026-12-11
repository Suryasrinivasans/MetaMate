import type { ButtonHTMLAttributes, ReactNode } from 'react'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: announced by screen readers and shown as a tooltip. */
  label: string
  icon: ReactNode
  size?: 'sm' | 'md'
  plain?: boolean
}

export function IconButton({ label, icon, size = 'md', plain, className = '', ...rest }: IconButtonProps) {
  const cls = ['mm-iconbtn', size === 'sm' && 'mm-iconbtn--sm', plain && 'mm-iconbtn--plain', className].filter(Boolean).join(' ')
  return (
    <button type="button" className={cls} aria-label={label} title={label} {...rest}>
      {icon}
    </button>
  )
}
