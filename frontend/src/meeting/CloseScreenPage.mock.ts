import type { FollowUpSlot } from '@/meeting/CloseScreenPage'

const day = (d: number, h: number) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0); return t.toISOString() }

export const followUpSlotsMock: FollowUpSlot[] = [
  { id: 's1', startsAt: day(1, 11) },
  { id: 's2', startsAt: day(2, 15) },
  { id: 's3', startsAt: day(3, 10) },
]

export const closeSummaryMock = 'You explored the dashboard and scheduled reports, then Priya walked you through pricing for a 25-person team.'
