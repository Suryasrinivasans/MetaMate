import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { LayoutGrid, List } from 'lucide-react'
import { ApiClientError } from '@/services/apiClient'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Shared building blocks of the analytics pages (warm card layout from designs/image.png). */

export function AnalyticsHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b pb-3">
        <p className="text-base font-semibold tracking-tight">Analytics</p>
        <nav aria-label="Analytics" className="flex gap-5 text-sm">
          <NavLink
            to="/analytics"
            end
            className={({ isActive }) => cn('flex items-center gap-1.5 pb-1 text-muted-foreground hover:text-foreground', isActive && 'border-b-2 border-foreground font-medium text-foreground')}
          >
            <LayoutGrid className="size-3.5" aria-hidden="true" /> Overview
          </NavLink>
          <NavLink
            to="/analytics/calls"
            className={({ isActive }) => cn('flex items-center gap-1.5 pb-1 text-muted-foreground hover:text-foreground', isActive && 'border-b-2 border-foreground font-medium text-foreground')}
          >
            <List className="size-3.5" aria-hidden="true" /> Calls
          </NavLink>
        </nav>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {actions}
      </div>
    </div>
  )
}

export function Panel({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className={cn('rounded-2xl border bg-card p-4 shadow-sm', className)}>
      {children}
    </section>
  )
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[11px] font-medium uppercase tracking-wider text-muted-foreground', className)}>{children}</p>
}

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between border-b pb-3">
      <h2 className="font-semibold">{children}</h2>
      {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
    </div>
  )
}

const AVATAR_TINTS = ['bg-orange-500', 'bg-sky-600', 'bg-violet-600', 'bg-emerald-600', 'bg-rose-500', 'bg-amber-600']

/** Initials avatar; the tint is decorative (the name is always printed beside it). */
export function Avatar({ name }: { name: string }) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return (
    <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white', AVATAR_TINTS[hash % AVATAR_TINTS.length])}>
      {initials(name)}
    </span>
  )
}

/** Explains an operator-auth failure and where to enter the key (never in the bundle). */
export function operatorErrorMessage(error: unknown): { message: string; needsKey: boolean } {
  if (error instanceof ApiClientError && (error.code === 'OPERATOR_AUTH_REQUIRED' || error.code === 'OPERATOR_AUTH_NOT_CONFIGURED')) {
    return { message: error.message, needsKey: error.code === 'OPERATOR_AUTH_REQUIRED' }
  }
  return { message: error instanceof Error ? error.message : 'Could not load analytics.', needsKey: false }
}

export function OperatorKeyHint() {
  return (
    <p className="mt-2 text-sm">
      Enter the operator key on the{' '}
      <Link to="/team" className="underline">
        Team page
      </Link>{' '}
      (kept for this tab only), then come back.
    </p>
  )
}
