import { ChevronLeft, ChevronRight, CalendarPlus, Video, BarChart3, Trash2, Sparkles, X } from 'lucide-react'
import type { DemoSummary, Tone } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { IconButton } from '@/common/components/IconButton'
import { Avatar } from '@/common/components/Avatar'
import { AvatarStack } from '@/common/components/AvatarStack'
import { SegmentedControl } from '@/common/components/SegmentedControl'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { AgentActivity } from '@/admin/calendar/components/AgentActivity'
import type { AgentActivityItem } from '@/admin/calendar/components/AgentActivity'
import { fmtTime, fmtDateLong, addMinutes } from '@/common/lib/format'
import '@/admin/admin.css'

export type CalendarView = 'week' | 'day' | 'month'

export interface CalendarPageProps {
  view: CalendarView
  onViewChange: (v: CalendarView) => void
  /** ISO date of the first visible day (Monday for week view). */
  rangeStart: string
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  demos: DemoSummary[]
  products: { id: string; name: string; tone: Tone }[]
  hiddenProductIds: string[]
  onToggleProduct: (id: string) => void
  selectedDemoId: string | null
  onSelectDemo: (id: string | null) => void
  activity: AgentActivityItem[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpenAsClient: (id: string) => void
  onViewAnalytics: (id: string) => void
  onCancelDemo: (id: string) => void
  /** Admin override: book manually (opens ScheduleModal). */
  onSchedule: () => void
  /** Used to draw the "now" line; pass new Date() from the app. */
  now: Date
}

const H0 = 8, H1 = 19, HP = 56

export function CalendarPage(p: CalendarPageProps) {
  const start = new Date(p.rangeStart); start.setHours(0, 0, 0, 0)
  const days = Array.from({ length: p.view === 'day' ? 1 : 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d })
  const label = new Intl.DateTimeFormat('en-US', p.view === 'day' ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'long', year: 'numeric' }).format(days[0])
  const visible = p.demos.filter((d) => !p.hiddenProductIds.includes(d.productId))
  const sel = p.demos.find((d) => d.id === p.selectedDemoId) ?? null
  return (
    <div className="mm-cal">
      <aside className="mm-cal__side">
        <Button block icon={<CalendarPlus size={16} />} variant="dark" onClick={p.onSchedule}>Book manually</Button>
        <p className="mm-fine" style={{ margin: '-4px 4px 0' }}>MetaMate books demos automatically. Use this only to book for a client yourself.</p>
        <section className="mm-cal__box"><h3 className="mm-cal__bt">Products</h3>
          {p.products.map((x) => (
            <label key={x.id} className="mm-check"><input type="checkbox" checked={!p.hiddenProductIds.includes(x.id)} onChange={() => p.onToggleProduct(x.id)} /><span className={`mm-cal__sw mm-cal__sw--${x.tone}`} aria-hidden /><span className="mm-truncate">{x.name}</span><span className="mm-fine">{p.demos.filter((d) => d.productId === x.id).length}</span></label>
          ))}
        </section>
        <div className="mm-cal__box"><AgentActivity items={p.activity} /></div>
      </aside>
      <section className="mm-cal__main" aria-label="Calendar">
        <div className="mm-cal__bar">
          <h1 className="mm-h2 mm-grow">{label}</h1>
          <SegmentedControl label="Calendar view" value={p.view} onChange={p.onViewChange} segments={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }]} />
          <div className="mm-row" style={{ gap: 6 }}><IconButton label="Previous" icon={<ChevronLeft size={16} />} onClick={p.onPrev} /><Button variant="secondary" size="sm" onClick={p.onToday}>Today</Button><IconButton label="Next" icon={<ChevronRight size={16} />} onClick={p.onNext} /></div>
        </div>
        {p.loading ? <LoadingRegion label="Loading calendar"><Skeleton height={560} radius={18} /></LoadingRegion>
          : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
          : p.view === 'month' ? <MonthGrid start={start} demos={visible} onSelect={p.onSelectDemo} now={p.now} />
          : (
            <div className="mm-cal__grid" style={{ ['--cols' as string]: days.length }}>
              <div className="mm-cal__heads"><span />{days.map((d) => <span key={d.toISOString()} className={d.toDateString() === p.now.toDateString() ? 'is-today' : ''}><em>{new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d)}</em><b>{d.getDate()}</b></span>)}</div>
              <div className="mm-cal__body" style={{ height: (H1 - H0) * HP }}>
                <div className="mm-cal__hours" aria-hidden>{Array.from({ length: H1 - H0 }, (_, i) => <span key={i} style={{ top: i * HP }}>{((H0 + i - 1) % 12) + 1} {H0 + i < 12 ? 'am' : 'pm'}</span>)}</div>
                {days.map((d) => {
                  const evs = visible.filter((x) => new Date(x.startsAt).toDateString() === d.toDateString())
                  const isToday = d.toDateString() === p.now.toDateString()
                  const nowTop = (p.now.getHours() + p.now.getMinutes() / 60 - H0) * HP
                  return (
                    <div key={d.toISOString()} className="mm-cal__col">
                      {isToday && nowTop > 0 && nowTop < (H1 - H0) * HP && <span className="mm-cal__now" style={{ top: nowTop }} aria-hidden />}
                      {evs.map((x) => {
                        const s = new Date(x.startsAt); const top = (s.getHours() + s.getMinutes() / 60 - H0) * HP; const h = Math.max(30, (x.durationMin / 60) * HP - 4)
                        return (
                          <button key={x.id} type="button" className={`mm-cal__ev mm-cal__ev--${x.productTone} ${x.id === p.selectedDemoId ? 'is-sel' : ''} ${x.status === 'done' ? 'is-past' : ''}`} style={{ top, height: h }} onClick={() => p.onSelectDemo(x.id)}
                            aria-label={`${x.client.name}, ${x.productName}, ${fmtTime(x.startsAt)}`}>
                            <b className="mm-truncate">{x.client.name}</b>{h > 40 && <span className="mm-truncate">{fmtTime(x.startsAt)} · {x.productName}</span>}
                            {x.bookedBy === 'agent' && h > 54 && <Sparkles size={11} className="mm-cal__agent" aria-label="Booked by MetaMate" />}
                          </button>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
      </section>
      {sel && (
        <aside className="mm-cal__detail" aria-label="Demo details">
          <div className="mm-row"><h2 className="mm-h3 mm-grow mm-truncate" title={`Demo with ${sel.client.name}`}>Demo with {sel.client.name}</h2><IconButton label="Close details" icon={<X size={16} />} size="sm" plain onClick={() => p.onSelectDemo(null)} /></div>
          <p className="mm-caption" style={{ margin: 0 }}>{fmtDateLong(sel.startsAt)} · {fmtTime(sel.startsAt)} – {fmtTime(addMinutes(sel.startsAt, sel.durationMin))}</p>
          <div className="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}><span className="mm-pill mm-pill--neutral">{sel.productName}</span>{sel.bookedBy === 'agent' && <span className="mm-pill mm-pill--ai"><Sparkles size={11} aria-hidden /> Booked by MetaMate</span>}</div>
          <code className="mm-mono mm-cal__code mm-truncate">demo.metamate.app/d/{sel.joinCode}</code>
          <div className="mm-row"><Avatar name={sel.client.name} size={32} /><span className="mm-grow mm-col" style={{ gap: 0 }}><b className="mm-truncate">{sel.client.name}</b><span className="mm-fine mm-truncate">{sel.client.company} · {sel.client.email}</span></span></div>
          <div className="mm-row"><AvatarStack names={sel.onCall.map((m) => m.name)} size={28} /><span className="mm-fine">{sel.pulledIn ? `${sel.pulledIn.name} was pulled in` : `${sel.onCall.filter((m) => m.status !== 'offline').length} specialists on call · no one assigned`}</span></div>
          <div className="mm-col" style={{ gap: 8 }}>
            {sel.status === 'done' ? <Button icon={<BarChart3 size={16} />} onClick={() => p.onViewAnalytics(sel.id)}>View call analytics</Button> : <Button icon={<Video size={16} />} onClick={() => p.onOpenAsClient(sel.id)}>Open as client</Button>}
            {sel.status === 'scheduled' && <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => p.onCancelDemo(sel.id)}>Cancel demo</Button>}
          </div>
        </aside>
      )}
    </div>
  )
}

function MonthGrid({ start, demos, onSelect, now }: { start: Date; demos: DemoSummary[]; onSelect: (id: string) => void; now: Date }) {
  const first = new Date(start.getFullYear(), start.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(1 - offset + i); return d })
  return (
    <div className="mm-cal__month" role="grid" aria-label="Month">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <span key={w} className="mm-cal__mh" role="columnheader">{w}</span>)}
      {cells.map((d) => {
        const evs = demos.filter((x) => new Date(x.startsAt).toDateString() === d.toDateString())
        return (
          <div key={d.toISOString()} role="gridcell" className={`mm-cal__mc ${d.getMonth() !== first.getMonth() ? 'is-out' : ''} ${d.toDateString() === now.toDateString() ? 'is-today' : ''}`}>
            <b>{d.getDate()}</b>
            {evs.slice(0, 2).map((x) => <button key={x.id} type="button" className={`mm-cal__chip mm-cal__ev--${x.productTone}`} onClick={() => onSelect(x.id)}><span className="mm-truncate">{fmtTime(x.startsAt)} {x.client.name}</span></button>)}
            {evs.length > 2 && <span className="mm-fine">+{evs.length - 2} more</span>}
          </div>
        )
      })}
    </div>
  )
}
