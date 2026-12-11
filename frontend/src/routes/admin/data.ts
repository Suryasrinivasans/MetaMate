import type { ClientSummary, DemoListItem, Product, TeamMember as ApiTeamMember, TeamMemberRole } from '@metamate/shared'
import type { Client, DemoSummary, ExpertCategory, ProductCardData, TeamMember, Tone } from '@/common/lib/types'
import { roleCategory, roleLabel, roleTopics, toAvailability, toDemoStatus, toneFor } from '@/routes/adapters'

/** Typed mappings from the directory / product APIs to the delivered Admin and Support props. */

const TONE_KEY = (id: string) => `mm.tone.${id}`
/** Tile colour is a UI preference only (there is no column for it): kept per browser, else derived from the id. */
export function productTone(id: string): Tone {
  const saved = localStorage.getItem(TONE_KEY(id))
  return saved === 'ink' || saved === 'bone' || saved === 'orange' || saved === 'gray' ? saved : toneFor(id)
}
export const saveProductTone = (id: string, tone: Tone) => localStorage.setItem(TONE_KEY(id), tone)

export function toProductCard(p: Product, demos: DemoListItem[], teamCount: number): ProductCardData {
  const own = demos.filter((d) => d.session.productId === p.id)
  const upcoming = own
    .filter((d) => d.session.scheduledFor && Date.parse(d.session.scheduledFor) > Date.now() && !['COMPLETED', 'FAILED'].includes(d.session.status))
    .map((d) => d.session.scheduledFor!)
    .sort()
  return {
    id: p.id,
    name: p.name,
    url: p.url,
    status: p.learningStatus === 'LEARNING' ? 'learning' : p.learningStatus === 'FAILED' ? 'failed' : 'ready',
    tone: productTone(p.id),
    // Every teammate can be pulled into any product's demo (no per-product assignment yet).
    teamCount,
    clientCount: new Set(own.map((d) => d.prospect.email.toLowerCase())).size,
    nextDemoAt: upcoming[0],
  }
}

export function toTeamMember(m: ApiTeamMember): TeamMember {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    role: roleLabel(m.role),
    category: roleCategory(m.role),
    topics: roleTopics(m.role),
    status: toAvailability(m.availabilityStatus),
    productIds: [],
  }
}

const CATEGORY_ROLE: Record<ExpertCategory, TeamMemberRole> = {
  pricing: 'BUSINESS_ANALYST',
  product: 'PRODUCT_SPECIALIST',
  integration: 'PRODUCT_SPECIALIST',
  sales: 'SALES',
  ops: 'OPERATIONS',
}
export const categoryRole = (c: ExpertCategory): TeamMemberRole => CATEGORY_ROLE[c]

/** Clients are prospects grouped by email: the email is their stable id. */
export function toClient(c: ClientSummary): Client {
  return { id: c.email, name: c.name, email: c.email, company: c.company ?? '', demoCount: c.demoCount }
}

export function toDemoSummary(d: DemoListItem): DemoSummary {
  const s = d.session
  const pulled = [...d.escalations].reverse().find((e) => e.assignee && (e.status === 'ACCEPTED' || e.status === 'RESOLVED'))
  return {
    id: s.id,
    productId: s.productId,
    productName: d.productName,
    productTone: productTone(s.productId),
    client: { id: d.prospect.email, name: d.prospect.name, company: d.prospect.company ?? '', email: d.prospect.email },
    startsAt: s.scheduledFor ?? s.startedAt ?? s.createdAt,
    durationMin: s.startedAt && s.endedAt ? Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60000)) : 30,
    status: toDemoStatus(s.status, s.scheduledFor),
    bookedBy: 'admin',
    joinCode: s.id.slice(0, 8),
    onCall: d.standby ? [{ id: d.standby.id, name: d.standby.name, role: roleLabel(d.standby.role), status: 'available' }] : [],
    pulledIn: pulled?.assignee ? { id: pulled.assignee.id, name: pulled.assignee.name, role: roleLabel(pulled.assignee.role) } : undefined,
  }
}
