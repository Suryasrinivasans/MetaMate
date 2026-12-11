/** Shared domain types used across pages. String unions only (no enums). */

export type Tone = 'ink' | 'bone' | 'orange' | 'gray'
export type Availability = 'available' | 'busy' | 'offline'
export type ExpertCategory = 'pricing' | 'product' | 'integration' | 'sales' | 'ops'
export type ProductStatus = 'ready' | 'learning' | 'failed'
export type DemoStatus = 'scheduled' | 'live' | 'done' | 'cancelled' | 'no-show'
export type BookedBy = 'agent' | 'admin'

export interface Person {
  id: string
  name: string
  email: string
}

export interface TeamMember extends Person {
  role: string
  category: ExpertCategory
  topics: string
  status: Availability
  productIds: string[]
}

export interface Client extends Person {
  company: string
  demoCount: number
}

export interface ProductCardData {
  id: string
  name: string
  url: string
  status: ProductStatus
  tone: Tone
  /** Optional logo image URL (SVG/WebP). Falls back to initials. */
  logoUrl?: string
  teamCount: number
  clientCount: number
  nextDemoAt?: string
  /** 0 to 100 while status is 'learning' */
  learningProgress?: number
}

export interface DemoSummary {
  id: string
  productId: string
  productName: string
  productTone: Tone
  client: Pick<Client, 'id' | 'name' | 'company' | 'email'>
  startsAt: string
  durationMin: number
  status: DemoStatus
  bookedBy: BookedBy
  joinCode: string
  /** Specialists on the product team who can be pulled in. */
  onCall: Pick<TeamMember, 'id' | 'name' | 'role' | 'status'>[]
  /** Set once a teammate was pulled in. */
  pulledIn?: Pick<TeamMember, 'id' | 'name' | 'role'>
}

export interface TranscriptLine {
  id: string
  speaker: 'ai' | 'client' | 'teammate'
  name: string
  text: string
  at: string
}
