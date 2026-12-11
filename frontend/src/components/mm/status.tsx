import type { SessionStatus } from '@metamate/shared'
import { Pill, type PillTone } from './ui'

const STATUS_LABEL: Record<SessionStatus, [PillTone, string]> = {
  CREATED: ['off', 'Created'],
  INITIALIZING: ['off', 'Preparing'],
  READY: ['blue', 'Upcoming'],
  IN_PROGRESS: ['ok', 'Live now'],
  ESCALATING: ['warn', 'Live · handoff'],
  COMPLETED: ['off', 'Completed'],
  FAILED: ['bad', 'Failed'],
}

export function SessionStatusPill({ status }: { status: SessionStatus }) {
  const [tone, label] = STATUS_LABEL[status]
  return <Pill tone={tone}>{label}</Pill>
}
