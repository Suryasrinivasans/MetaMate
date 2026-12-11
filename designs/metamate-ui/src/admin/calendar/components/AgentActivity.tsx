import { MessageSquare, CalendarDays, CalendarCheck, Mail, Clock, CalendarSync, Sparkles } from 'lucide-react'

export type AgentEventKind = 'request' | 'offer' | 'booked' | 'invite' | 'reminder' | 'reschedule' | 'cancel'
export interface AgentActivityItem { id: string; kind: AgentEventKind; text: string; /** pre-formatted, e.g. "3 min ago" */ when: string }

const ICONS = { request: MessageSquare, offer: CalendarDays, booked: CalendarCheck, invite: Mail, reminder: Clock, reschedule: CalendarSync, cancel: CalendarDays } as const

/** What the scheduling agent did, newest first. */
export function AgentActivity({ items, title = 'Agent activity' }: { items: AgentActivityItem[]; title?: string }) {
  return (
    <section className="mm-agentfeed" aria-label={title}>
      <h3 className="mm-agentfeed__t"><Sparkles size={14} aria-hidden /> {title}</h3>
      {items.length ? (
        <ol>
          {items.map((x) => { const Ic = ICONS[x.kind]; return (
            <li key={x.id} className={`is-${x.kind}`}><span className="mm-agentfeed__ic" aria-hidden><Ic size={13} /></span><span className="mm-grow"><span className="mm-agentfeed__x">{x.text}</span><span className="mm-fine">{x.when}</span></span></li>
          ) })}
        </ol>
      ) : <p className="mm-fine">No agent activity yet. Requests and bookings show up here.</p>}
    </section>
  )
}
