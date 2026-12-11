export interface CallRow {
  id: string
  at: string
  clientName: string
  company: string
  productName: string
  durationMin: number
  /** Teammate who was pulled in, or null if MetaMate handled it alone. */
  pulledIn: string | null
  outcome: string
  topic: string
  rating: 0 | 1 | 2 | 3 | 4 | 5
}

export interface AnalyticsKpis { demos: number; avgMinutes: number; selfServedPct: number; followUps: number; questions: number; confusions: number; humanAssisted: number }
export interface TopicCount { label: string; count: number }
export type FeedKind = 'done' | 'human' | 'warn'
export interface FeedItem { id: string; kind: FeedKind; title: string; detail: string; when: string; callId: string }
