import type { ReactNode } from 'react'

export interface EmptyStateProps { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode; plain?: boolean }

export function EmptyState({ icon, title, body, action, plain }: EmptyStateProps) {
  return (
    <div className={`mm-state ${plain ? 'mm-state--plain' : ''}`}>
      <div className="mm-state__icon" aria-hidden>{icon}</div>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  )
}
