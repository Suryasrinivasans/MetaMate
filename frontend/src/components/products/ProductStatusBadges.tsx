import type { ProductLearningStatus } from '@metamate/shared'
import { Badge } from '@/components/ui/badge'

/** Text labels for the real learning status from the backend; never implies learning that hasn't happened. */
const LEARNING_LABELS: Record<ProductLearningStatus, { label: string; variant: 'outline' | 'secondary' | 'default' | 'destructive' }> = {
  NOT_STARTED: { label: 'Not learned yet', variant: 'outline' },
  LEARNING: { label: 'Learning in progress', variant: 'secondary' },
  COMPLETED: { label: 'Learned', variant: 'default' },
  FAILED: { label: 'Learning failed', variant: 'destructive' },
}

export function LearningStatusBadge({ status }: { status: ProductLearningStatus }) {
  const { label, variant } = LEARNING_LABELS[status]
  return <Badge variant={variant}>{label}</Badge>
}

/** Based only on the public `hasTestCredentials` flag; credentials themselves are never sent to the browser. */
export function CredentialStatusBadge({ configured }: { configured: boolean }) {
  return <Badge variant={configured ? 'secondary' : 'outline'}>{configured ? 'Test login configured' : 'No test login'}</Badge>
}
