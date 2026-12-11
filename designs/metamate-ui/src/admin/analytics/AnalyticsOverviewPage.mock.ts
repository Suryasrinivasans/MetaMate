import type { AnalyticsKpis, CallRow, FeedItem, TopicCount } from '@/admin/analytics/types'
import type { CallDetail } from '@/admin/analytics/CallDetailPage'

const ago = (d: number, h: number) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, 0, 0, 0); return t.toISOString() }

export const kpisMock: AnalyticsKpis = { demos: 6, avgMinutes: 29, selfServedPct: 40, followUps: 4, questions: 8, confusions: 2, humanAssisted: 3 }
export const last7Mock = ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'].map((label, i) => ({ label, count: [1, 0, 0, 2, 1, 1, 2][i] }))
export const topicsMock: TopicCount[] = [{ label: 'Pricing', count: 3 }, { label: 'Security', count: 2 }, { label: 'Reports', count: 2 }, { label: 'Integrations', count: 1 }]
export const feedMock: FeedItem[] = [
  { id: 'f1', kind: 'done', title: 'Jordan Mehta booked a follow-up', detail: 'Northwind Analytics · 24 min', when: '1 d', callId: 'k5' },
  { id: 'f2', kind: 'human', title: 'Priya joined for pricing', detail: 'Atlas HR · Jordan Mehta', when: '3 d', callId: 'k3' },
  { id: 'f3', kind: 'warn', title: 'Confusion: seat-based pricing', detail: 'Harbor CRM · Sana Qureshi', when: '2 d', callId: 'k4' },
]

export const callsMock: CallRow[] = [
  { id: 'k5', at: ago(1, 16), clientName: 'Jordan Mehta', company: 'Acme Retail', productName: 'Northwind Analytics', durationMin: 24, pulledIn: null, outcome: 'Follow-up booked', topic: 'Reports', rating: 5 },
  { id: 'k4', at: ago(2, 11), clientName: 'Sana Qureshi', company: 'Globex Foods', productName: 'Harbor CRM', durationMin: 41, pulledIn: 'Meera Iyer', outcome: 'Trial started', topic: 'Integrations', rating: 4 },
  { id: 'k3', at: ago(3, 9), clientName: 'Jordan Mehta', company: 'Acme Retail', productName: 'Atlas HR', durationMin: 52, pulledIn: 'Priya Shah', outcome: 'Wants a proposal', topic: 'Pricing', rating: 5 },
]

const names = ['Alexandria Montgomery-Vandenberg', 'Kenji Watanabe', 'Fatima Al-Sayed', 'Lucas Ferreira', 'Ingrid Johansson', 'Tunde Bakare']
/** 55 rows for the long-content state. */
export const manyCallsMock: CallRow[] = Array.from({ length: 55 }, (_, i) => ({
  id: `m${i}`, at: ago(i % 30, 9 + (i % 8)), clientName: names[i % names.length], company: i % 5 === 0 ? 'International Consolidated Retail Holdings Group' : 'Example Co',
  productName: i % 4 === 0 ? 'Northwind Enterprise Retail Analytics and Forecasting Platform' : 'Harbor CRM', durationMin: 10 + (i % 45), pulledIn: i % 3 === 0 ? 'Priya Shah' : null,
  outcome: ['Follow-up booked', 'Trial started', 'Wants a proposal', 'Not a fit'][i % 4], topic: 'Pricing', rating: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
}))

export const callDetailMock: CallDetail = {
  id: 'k3', title: 'Demo with Jordan Mehta', dateLabel: 'Dec 8 · 9:30 AM', productName: 'Atlas HR', productTone: 'orange', outcome: 'Wants a proposal', rating: 5,
  summary: 'Jordan explored employee records and leave tracking. Priya joined for 9 minutes to walk through pricing for a 120-person team, then MetaMate wrapped up with onboarding.',
  nextStep: 'Send a proposal for 120 seats with annual billing', clientName: 'Jordan Mehta', clientCompany: 'Acme Retail', clientEmail: 'jordan@example.com',
  durationMin: 52, pagesShown: 5, teammate: { name: 'Priya Shah', role: 'Account Manager', joinedAt: 31, leftAt: 40, topic: 'pricing and contracts' },
  timeline: [{ minute: 0, label: 'Demo started', by: 'ai' }, { minute: 6, label: 'Opened Employees', by: 'ai' }, { minute: 18, label: 'Opened Leave', by: 'ai' }, { minute: 31, label: 'Priya joined', by: 'human' }, { minute: 40, label: 'MetaMate resumed', by: 'ai' }, { minute: 47, label: 'Opened Onboarding', by: 'ai' }],
  questions: [{ text: 'Can managers approve leave on mobile?', topic: 'Leave', answeredBy: 'ai' }, { text: 'How does pricing work for 120 people?', topic: 'Pricing', answeredBy: 'human' }, { text: 'Is there an onboarding checklist?', topic: 'Onboarding', answeredBy: 'ai' }],
  interests: ['Leave tracking', 'Mobile approvals', 'Annual billing'], confusion: ['Seat-based pricing'],
}
