import type { DemoSummary } from '@/common/lib/types'
import type { PastDemo } from '@/support/SupportDashboardPage'
import type { HandoffBriefData } from '@/meeting/components/HandoffBrief'

const day = (d: number, h: number, m = 0) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, m, 0, 0); return t.toISOString() }
const team: DemoSummary['onCall'] = [
  { id: 'e1', name: 'Priya Shah', role: 'Account Manager', status: 'available' },
  { id: 'e2', name: 'Arjun Rao', role: 'Product Specialist', status: 'available' },
  { id: 'e4', name: 'Karan Dev', role: 'Sales Lead', status: 'busy' },
]

export const upcomingMock: DemoSummary[] = [
  { id: 'd1', productId: 'pj1', productName: 'Northwind Analytics', productTone: 'ink', client: { id: 'c1', name: 'Jordan Mehta', company: 'Acme Retail', email: 'jordan@example.com' }, startsAt: new Date(Date.now() + 50 * 60000).toISOString(), durationMin: 30, status: 'scheduled', bookedBy: 'agent', joinCode: 'ab12cd', onCall: team },
  { id: 'd2', productId: 'pj1', productName: 'Northwind Analytics', productTone: 'ink', client: { id: 'c2', name: 'Sana Qureshi', company: 'Globex Foods', email: 'sana@example.com' }, startsAt: day(1, 10), durationMin: 30, status: 'scheduled', bookedBy: 'agent', joinCode: 'cd34ef', onCall: team },
  { id: 'd3', productId: 'pj3', productName: 'Atlas HR', productTone: 'orange', client: { id: 'c1', name: 'Jordan Mehta', company: 'Acme Retail', email: 'jordan@example.com' }, startsAt: day(3, 11), durationMin: 45, status: 'scheduled', bookedBy: 'admin', joinCode: 'mn34op', onCall: team.slice(0, 1) },
]

export const pastMock: PastDemo[] = [
  { id: 'p1', demo: { ...upcomingMock[0], id: 'pd1', startsAt: day(-1, 16) }, outcome: 'Follow-up booked', summary: 'Jordan reviewed scheduled reports and CSV exports.', durationLabel: '24 min', pulledInName: null, hasAnalytics: true },
  { id: 'p2', demo: { ...upcomingMock[2], id: 'pd2', startsAt: day(-3, 9, 30) }, outcome: 'Wants a proposal', summary: 'Explored employee records and leave tracking. Priya covered pricing.', durationLabel: '52 min', pulledInName: 'Priya Shah', hasAnalytics: true },
  { id: 'p3', demo: { ...upcomingMock[1], id: 'pd3', startsAt: day(-4, 14) }, outcome: 'No-show', summary: '', durationLabel: '0 min', pulledInName: null, hasAnalytics: false },
]

export const briefMock: HandoffBriefData = {
  clientName: 'Jordan Mehta', company: 'Acme Retail', productName: 'Northwind Analytics', topic: 'pricing and contracts',
  triggerQuestion: 'What do the plans cost for 25 people?', covered: ['Dashboard', 'Scheduled reports', 'CSV export'],
  caresAbout: ['Pricing for 25 seats', 'Evaluating this quarter', 'Store-level reports'],
  transcript: [
    { id: 'b1', speaker: 'ai', name: 'MetaMate', text: 'This is your dashboard: revenue, orders, margin and stock-outs at a glance.', at: day(0, 9) },
    { id: 'b2', speaker: 'client', name: 'Jordan Mehta', text: 'What do the plans cost for 25 people?', at: day(0, 9) },
    { id: 'b3', speaker: 'ai', name: 'MetaMate', text: "That's best answered by Priya, our Account Manager. Let me bring her in.", at: day(0, 9) },
  ],
}
