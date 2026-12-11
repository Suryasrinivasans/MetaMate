import type { LobbyDemo } from '@/meeting/ProspectLobbyPage'

const inMinutes = (m: number) => new Date(Date.now() + m * 60000).toISOString()

export const lobbyDemoMock: LobbyDemo = {
  productName: 'Northwind Analytics',
  startsAt: inMinutes(8),
  durationMin: 30,
  clientName: 'Jordan Mehta',
  company: 'Acme Retail',
  onCallNames: ['Priya Shah', 'Arjun Rao', 'Karan Dev'],
  onCallRoles: ['Account Manager', 'Product Specialist', 'Sales Lead'],
}

export const lobbyDemoLongMock: LobbyDemo = {
  ...lobbyDemoMock,
  productName: 'Northwind Enterprise Retail Analytics and Forecasting Platform',
  clientName: 'Alexandria Montgomery-Vandenberg',
  company: 'International Consolidated Retail Holdings Group',
}
