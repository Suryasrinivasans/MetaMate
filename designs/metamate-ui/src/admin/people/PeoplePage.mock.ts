import type { Client } from '@/common/lib/types'
export { membersMock, manyMembersMock, productsMock } from '@/support/SupportTeamPage.mock'

export const clientsMock: Client[] = [
  { id: 'c1', name: 'Jordan Mehta', email: 'jordan@example.com', company: 'Acme Retail', demoCount: 3 },
  { id: 'c2', name: 'Sana Qureshi', email: 'sana@example.com', company: 'Globex Foods', demoCount: 2 },
  { id: 'c3', name: 'Ravi Menon', email: 'ravi@example.com', company: 'Initech', demoCount: 1 },
]
