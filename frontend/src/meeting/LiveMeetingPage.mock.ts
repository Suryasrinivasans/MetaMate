import type { TranscriptLine } from '@/common/lib/types'
import type { MeetingParticipant, TeammateRef } from '@/meeting/types'

const at = (m: number) => new Date(Date.now() - m * 60000).toISOString()

export const transcriptMock: TranscriptLine[] = [
  { id: 't1', speaker: 'ai', name: 'MetaMate', text: "Hi Jordan, I'm MetaMate. I'll show you around Northwind Analytics live. If you'd like a human at any point, just ask.", at: at(6) },
  { id: 't2', speaker: 'ai', name: 'MetaMate', text: 'This is your dashboard: revenue, orders, margin and stock-outs at a glance.', at: at(5) },
  { id: 't3', speaker: 'client', name: 'You', text: 'Can I schedule reports every Monday?', at: at(4) },
  { id: 't4', speaker: 'ai', name: 'MetaMate', text: 'Yes. Reports run on a schedule and export to CSV in one click. Here is the Reports page.', at: at(3) },
  { id: 't5', speaker: 'client', name: 'You', text: 'What do the plans cost for 25 people?', at: at(2) },
]

export const clientMock: MeetingParticipant = { id: 'c1', name: 'Jordan Mehta', subtitle: 'Acme Retail', kind: 'client', micOn: true, speaking: false }
export const teammateRefMock: TeammateRef = { id: 'e1', name: 'Priya Shah', role: 'Account Manager' }
export const teammateMock: MeetingParticipant = { id: 'e1', name: 'Priya Shah', subtitle: 'Account Manager', kind: 'teammate', micOn: true, speaking: true }
export const onCallMock = ['Priya Shah', 'Arjun Rao', 'Karan Dev']
export const suggestionsMock = ['What do the plans cost?', 'Is SSO supported?', 'Can it integrate with our ERP?', 'Show me the reports', 'Talk to a human']
