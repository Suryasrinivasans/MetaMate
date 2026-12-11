import type { AgentStepResult, BookingResult, ProductOption, RequestFormValues, SlotOption } from '@/request/RequestDemoPage'

const day = (d: number, h: number, m = 0) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, m, 0, 0); return t.toISOString() }

export const productOptionsMock: ProductOption[] = [
  { id: 'pj1', name: 'Northwind Analytics', tone: 'ink', onCallCount: 3 },
  { id: 'pj2', name: 'Harbor CRM', tone: 'bone', onCallCount: 2 },
  { id: 'pj3', name: 'Atlas HR', tone: 'orange', onCallCount: 1 },
]

export const formMock: RequestFormValues = {
  name: 'Ravi Menon', email: 'ravi@example.com', company: 'Initech', productId: null,
  message: 'We run 40 retail stores. Can you show me the reports and dashboards, and how pricing works for our team?',
}

export const stepsMock: AgentStepResult[] = [
  { title: 'Read your request', detail: '“We run 40 retail stores. Can you show me the reports…”' },
  { title: 'Matched the product: Northwind Analytics', detail: 'You mentioned “reports”, “dashboards”' },
  { title: 'Checked 3 specialist calendars', detail: 'Priya · Account Manager, Arjun · Product Specialist, Karan · Sales Lead' },
  { title: 'Found 3 times that work', detail: 'Each has specialists on call' },
]

export const slotsMock: SlotOption[] = [
  { id: 's1', startsAt: day(3, 11), onCallCount: 3 },
  { id: 's2', startsAt: day(4, 10, 30), onCallCount: 3 },
  { id: 's3', startsAt: day(5, 16), onCallCount: 2 },
]

export const bookingMock: BookingResult = { productName: 'Northwind Analytics', startsAt: day(3, 11), durationMin: 30, joinUrl: 'https://demo.metamate.app/d/7rspw0', email: 'ravi@example.com', onCallCount: 3 }
