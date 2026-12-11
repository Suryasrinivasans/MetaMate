import type { ProductCardData } from '@/common/lib/types'

const day = (d: number, h: number) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0); return t.toISOString() }

export const productsMock: ProductCardData[] = [
  { id: 'pj1', name: 'Northwind Analytics', url: 'app.northwind-demo.com', status: 'ready', tone: 'ink', teamCount: 3, clientCount: 2, nextDemoAt: day(0, 15) },
  { id: 'pj2', name: 'Harbor CRM', url: 'app.harborcrm.io', status: 'ready', tone: 'bone', teamCount: 2, clientCount: 1, nextDemoAt: day(2, 14) },
  { id: 'pj3', name: 'Atlas HR', url: 'demo.atlashr.com', status: 'ready', tone: 'orange', teamCount: 2, clientCount: 1, nextDemoAt: day(3, 11) },
  { id: 'pj4', name: 'Globex Ops', url: 'ops.globex.app', status: 'learning', tone: 'gray', teamCount: 1, clientCount: 0, learningProgress: 64 },
]

export const productsLongMock: ProductCardData[] = [
  { id: 'l1', name: 'Northwind Enterprise Retail Analytics and Forecasting Platform', url: 'https://enterprise-analytics.northwind-retail-group.example.com/workspace/eu-west-1/demo-sandbox', status: 'ready', tone: 'ink', teamCount: 14, clientCount: 236, nextDemoAt: day(0, 15) },
  { id: 'l2', name: 'Harbor', url: 'harbor.io', status: 'failed', tone: 'bone', teamCount: 0, clientCount: 0 },
  ...productsMock.slice(2),
]
