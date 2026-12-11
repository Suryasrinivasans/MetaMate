import type { TeamMember } from '@/common/lib/types'

export const productsMock = [{ id: 'pj1', name: 'Northwind Analytics' }, { id: 'pj2', name: 'Harbor CRM' }, { id: 'pj3', name: 'Atlas HR' }]

export const membersMock: TeamMember[] = [
  { id: 'e1', name: 'Priya Shah', email: 'priya@example.com', role: 'Account Manager', category: 'pricing', topics: 'Pricing, contracts', status: 'available', productIds: ['pj1', 'pj3'] },
  { id: 'e2', name: 'Arjun Rao', email: 'arjun@example.com', role: 'Product Specialist', category: 'product', topics: 'Security, SSO', status: 'available', productIds: ['pj1', 'pj2'] },
  { id: 'e3', name: 'Meera Iyer', email: 'meera@example.com', role: 'Business Analyst', category: 'integration', topics: 'Custom integrations', status: 'busy', productIds: ['pj2'] },
  { id: 'e4', name: 'Karan Dev', email: 'karan@example.com', role: 'Sales Lead', category: 'sales', topics: 'Trials, proposals', status: 'available', productIds: ['pj1'] },
  { id: 'e5', name: 'Neha Paul', email: 'neha@example.com', role: 'Ops Manager', category: 'ops', topics: 'Onboarding, support', status: 'offline', productIds: ['pj3'] },
]

const first = ['Aarav', 'Maya', 'Liam', 'Zara', 'Noah', 'Isha', 'Ethan', 'Sofia', 'Kabir', 'Ava']
const last = ['Kapoor', 'Fernandes', 'Okafor', 'Lindqvist', 'Nakamura', 'Gonzalez-Whitfield', 'Rahman', 'Moreau']
/** 60 rows with some very long values, for the long-content state. */
export const manyMembersMock: TeamMember[] = Array.from({ length: 60 }, (_, i) => ({
  id: `m${i}`, name: `${first[i % first.length]} ${last[i % last.length]}${i % 13 === 0 ? ' Montgomery-Vandenberg' : ''}`,
  email: `${first[i % first.length].toLowerCase()}.${i}@example.com`, role: i % 7 === 0 ? 'Senior Enterprise Solutions Architect, EMEA and APAC' : ['Account Manager', 'Product Specialist', 'Sales Lead', 'Ops Manager'][i % 4],
  category: (['pricing', 'product', 'sales', 'ops', 'integration'] as const)[i % 5], topics: i % 9 === 0 ? 'Enterprise procurement, security questionnaires, SSO/SAML, data residency' : 'Pricing, demos',
  status: (['available', 'busy', 'offline'] as const)[i % 3], productIds: i % 2 ? ['pj1'] : ['pj2', 'pj3'],
}))
