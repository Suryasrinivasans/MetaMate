import type { DemoSummary } from '@/common/lib/types'
import type { AgentActivityItem } from '@/admin/calendar/components/AgentActivity'
import { upcomingMock, pastMock } from '@/support/SupportDashboardPage.mock'

export const calendarDemosMock: DemoSummary[] = [
  ...upcomingMock,
  ...pastMock.filter((x) => x.hasAnalytics).map((x) => ({ ...x.demo, status: 'done' as const, pulledIn: x.pulledInName ? { id: 'e1', name: x.pulledInName, role: 'Account Manager' } : undefined })),
]

export const activityMock: AgentActivityItem[] = [
  { id: 'a1', kind: 'reminder', text: 'Reminder sent to Jordan Mehta · demo later today', when: '14 min ago' },
  { id: 'a2', kind: 'booked', text: 'Booked Sana Qureshi · Northwind Analytics · tomorrow 10:00 AM', when: '3 h ago' },
  { id: 'a3', kind: 'offer', text: 'Offered 3 times to Sana Qureshi', when: '3 h ago' },
  { id: 'a4', kind: 'request', text: 'Demo request from Sana Qureshi (Globex Foods)', when: '3 h ago' },
  { id: 'a5', kind: 'reschedule', text: "Rescheduled Jordan Mehta · Atlas HR to Monday 11:00 AM at the client's request", when: '1 d ago' },
]
