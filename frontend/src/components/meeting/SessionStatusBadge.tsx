import type { SessionStatus } from '@metamate/shared'
import { Badge } from '@/components/ui/badge'

/** Real backend session status, in plain words. */
const LABELS: Record<SessionStatus, { label: string; variant: 'outline' | 'secondary' | 'default' | 'destructive' }> = {
  CREATED: { label: 'Setting up', variant: 'outline' },
  INITIALIZING: { label: 'Setting up', variant: 'outline' },
  READY: { label: 'Ready to start', variant: 'secondary' },
  IN_PROGRESS: { label: 'Demo in progress', variant: 'default' },
  ESCALATING: { label: 'Bringing in a teammate', variant: 'secondary' },
  COMPLETED: { label: 'Ended', variant: 'outline' },
  FAILED: { label: 'Failed', variant: 'destructive' },
}

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const { label, variant } = LABELS[status]
  return (
    <Badge variant={variant} aria-label={`Demo status: ${label}`}>
      {label}
    </Badge>
  )
}
