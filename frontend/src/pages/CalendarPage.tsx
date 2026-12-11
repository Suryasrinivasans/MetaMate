import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import type { DemoListItem } from '@metamate/shared'
import { GlassOrb } from '@/components/mm/Orb'
import ScheduleModal from '@/components/mm/ScheduleModal'
import { SessionStatusPill } from '@/components/mm/status'
import { ErrorNote, PageHead, PageLoading, Seg } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime } from '@/lib/format'
import { listDemos } from '@/services/directoryApi'

const HOURS = Array.from({ length: 12 }, (_, i) => 8 + i) // 08:00-19:00
const DAY_MS = 24 * 3600_000

function startOfWeek(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  const day = (x.getDay() + 6) % 7 // Monday first
  x.setDate(x.getDate() - day)
  return x
}
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
const whenOf = (d: DemoListItem) => new Date(d.session.scheduledFor ?? d.session.startedAt ?? d.session.createdAt)

/** Admin → Calendar: the week's demos (real sessions) and scheduling. */
export default function CalendarPage() {
  const navigate = useNavigate()
  const demos = useLoad((s) => listDemos(s), [])
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const [scheduling, setScheduling] = useState(false)
  const today = new Date()
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(weekStart.getTime() + i * DAY_MS)), [weekStart])

  const all = demos.state.status === 'ready' ? demos.state.data : []
  const inWeek = all.filter((d) => {
    const t = whenOf(d).getTime()
    return t >= weekStart.getTime() && t < weekStart.getTime() + 7 * DAY_MS
  })
  const upcoming = all
    .filter((d) => d.session.scheduledFor && new Date(d.session.scheduledFor).getTime() > Date.now() && d.session.status === 'READY')
    .sort((a, b) => whenOf(a).getTime() - whenOf(b).getTime())
  const next = upcoming[0]

  const scheduleButton = (
    <button type="button" className="btn" onClick={() => setScheduling(true)}>
      <CalendarPlus size={16} style={{ verticalAlign: -3 }} /> Schedule demo
    </button>
  )

  return (
    <>
      <PageHead title="Calendar" sub="Every scheduled and past demo, by week." actions={scheduleButton} />
      {demos.state.status === 'loading' && <PageLoading />}
      {demos.state.status === 'error' && <ErrorNote message={demos.state.message} />}
      {demos.state.status === 'ready' && (
        <div className="cal">
          <aside className="crail" aria-label="Up next">
            <div className="cbox nextcard">
              <div className="fine" style={{ opacity: 0.7 }}>
                Up next
              </div>
              {next ? (
                <>
                  <div className="t17s" style={{ marginTop: 6 }}>
                    {next.prospect.name}
                  </div>
                  <div className="fine" style={{ opacity: 0.8 }}>
                    {next.productName} · {formatDateTime(next.session.scheduledFor!)}
                  </div>
                  <div className="fine" style={{ opacity: 0.8, marginTop: 4 }}>
                    Standby: {next.standby?.name ?? 'none'}
                  </div>
                </>
              ) : (
                <div className="fine" style={{ marginTop: 6, opacity: 0.85 }}>
                  Nothing scheduled yet.
                </div>
              )}
              <span className="nextorb" aria-hidden="true">
                <GlassOrb size={64} />
              </span>
            </div>
            <div className="cbox">
              <div className="fine" style={{ opacity: 0.7, marginBottom: 6 }}>
                Coming up · {upcoming.length}
              </div>
              {upcoming.slice(0, 5).map((d) => (
                <div key={d.session.id} className="cload">
                  <span className="fine" style={{ fontFamily: 'var(--mono)' }}>
                    {whenOf(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                  <span className="fine" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {d.prospect.name} · {d.productName}
                  </span>
                </div>
              ))}
              {upcoming.length === 0 && <div className="fine" style={{ opacity: 0.6 }}>None</div>}
            </div>
          </aside>

          <section className="cmain" aria-label="Week">
            <div className="chead">
              <div className="ctitle">{weekStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
              <Seg
                label="Calendar view"
                value="week"
                onChange={() => undefined}
                options={[
                  { value: 'day', label: 'Day', disabled: true, title: 'Coming soon' },
                  { value: 'week', label: 'Week' },
                  { value: 'month', label: 'Month', disabled: true, title: 'Coming soon' },
                ]}
              />
              <button type="button" className="ctoday" onClick={() => setWeekStart(startOfWeek(new Date()))}>
                Today
              </button>
              <span className="mm-weeknav">
                <button type="button" className="cnav" aria-label="Previous week" onClick={() => setWeekStart(new Date(weekStart.getTime() - 7 * DAY_MS))}>
                  <ChevronLeft size={16} />
                </button>
                <button type="button" className="cnav" aria-label="Next week" onClick={() => setWeekStart(new Date(weekStart.getTime() + 7 * DAY_MS))}>
                  <ChevronRight size={16} />
                </button>
              </span>
            </div>
            <div className="calgrid" role="grid" aria-label="Demos this week">
              <div />
              {days.map((d) => (
                <div key={d.toISOString()} className={'calhead' + (sameDay(d, today) ? ' today' : '')} role="columnheader">
                  <div className="fine mut">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
                  <div className="t17s">{d.getDate()}</div>
                </div>
              ))}
              {HOURS.map((h) => (
                <div key={h} style={{ display: 'contents' }} role="row">
                  <div className="caltime">{`${String(h).padStart(2, '0')}:00`}</div>
                  {days.map((d) => {
                    const items = inWeek.filter((x) => {
                      const w = whenOf(x)
                      const hour = Math.min(Math.max(w.getHours(), HOURS[0]!), HOURS[HOURS.length - 1]!)
                      return sameDay(w, d) && hour === h
                    })
                    return (
                      <div key={d.toISOString() + h} className="calcell" role="gridcell">
                        {items.map((x) => {
                          const w = whenOf(x)
                          const past = w.getTime() < Date.now() || x.session.status === 'COMPLETED'
                          return (
                            <button
                              key={x.session.id}
                              type="button"
                              className={'calevt' + (past ? ' past' : sameDay(w, today) ? ' today' : '')}
                              onClick={() => navigate(`/admin/analytics/calls/${x.session.id}`)}
                              title={`${x.prospect.name} · ${x.productName}`}
                            >
                              <b>{w.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
                              {x.prospect.name}
                              <span className="fine mut" style={{ display: 'block' }}>
                                {x.productName}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            {inWeek.length === 0 && (
              <p className="fine mut" style={{ padding: '12px 24px' }}>
                No demos this week.
              </p>
            )}
          </section>
        </div>
      )}
      {demos.state.status === 'ready' && upcoming.length > 0 && (
        <section style={{ marginTop: 24 }} aria-labelledby="list-h">
          <h2 id="list-h" className="h3" style={{ marginBottom: 10 }}>
            Upcoming demos
          </h2>
          <div className="mm-tablewrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Client</th>
                  <th>Product</th>
                  <th>Standby</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((d) => (
                  <tr key={d.session.id}>
                    <td>{formatDateTime(d.session.scheduledFor!)}</td>
                    <td>{d.prospect.name}</td>
                    <td>{d.productName}</td>
                    <td>{d.standby?.name ?? <span className="mut">None</span>}</td>
                    <td>
                      <SessionStatusPill status={d.session.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <ScheduleModal open={scheduling} onOpenChange={setScheduling} onScheduled={() => demos.reload()} />
    </>
  )
}
