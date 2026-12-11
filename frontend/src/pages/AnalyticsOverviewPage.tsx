import { Link } from 'react-router'
import { BarChart3 } from 'lucide-react'
import type { AnalyticsOverview } from '@metamate/shared'
import { roleName } from '@/components/meeting/EscalationOverlay'
import { Avatar } from '@/components/mm/Orb'
import { EmptyState, ErrorNote, PageHead, PageLoading } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDuration } from '@/lib/format'
import { getOverview } from '@/services/analyticsApi'

const sentence = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')
const shortTime = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Share of started demos MetaMate handled without pulling in a person. */
function Gauge({ value }: { value: number | null }) {
  const r = 44
  const c = 2 * Math.PI * r
  const pct = value ?? 0
  return (
    <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label={value === null ? 'No data yet' : `${Math.round(pct * 100)} percent`}>
      <circle cx="56" cy="56" r={r} fill="none" stroke="#efe9df" strokeWidth="12" />
      <circle cx="56" cy="56" r={r} fill="none" stroke="#ea2804" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 56 56)" />
      <text x="56" y="62" textAnchor="middle" fontFamily="var(--disp)" fontSize="22" fontWeight="600" fill="#202020">
        {value === null ? '—' : `${Math.round(pct * 100)}%`}
      </text>
    </svg>
  )
}

function Body({ data }: { data: AnalyticsOverview }) {
  const t = data.totals
  const started = data.byDay.reduce((n, d) => n + d.demos, 0)
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.demos))
  const selfServe = t.completed + t.live > 0 ? Math.max(0, (t.completed + t.live - t.humanAssisted) / (t.completed + t.live)) : null
  const maxTopic = Math.max(1, ...data.topics.map((x) => x.count))

  return (
    <>
      <div className="mm-kpis">
        <div className="mm-kpi hl">
          <b>{t.demos}</b>
          <span>
            Demos · {t.live} live · {t.upcoming} upcoming
          </span>
        </div>
        <div className="mm-kpi">
          <b>{formatDuration(t.avgDurationSeconds)}</b>
          <span>Average length</span>
        </div>
        <div className="mm-kpi">
          <b>
            {t.questions}
            {t.unanswered > 0 && <small> · {t.unanswered} open</small>}
          </b>
          <span>Questions asked</span>
        </div>
        <div className="mm-kpi">
          <b>
            {t.averageRating ?? '—'}
            {t.averageRating !== null && <small>/5</small>}
          </b>
          <span>{t.ratings ? `Prospect rating · ${t.ratings} rating${t.ratings > 1 ? 's' : ''}` : 'Prospect rating · none yet'}</span>
        </div>
      </div>

      <div className="mm-bento">
        <section className="card b4" aria-labelledby="g-h">
          <h2 id="g-h" className="h3">
            Handled by MetaMate
          </h2>
          <div className="mm-gauge" style={{ marginTop: 12 }}>
            <Gauge value={selfServe} />
            <p className="cap mut">
              {selfServe === null ? 'Appears once demos have run.' : `${t.humanAssisted} of ${t.completed + t.live} demos needed a person from the team.`}
            </p>
          </div>
        </section>

        <section className="card b8" aria-labelledby="a-h">
          <div className="mm-cardhead">
            <h2 id="a-h" className="h3">
              Activity · last 14 days
            </h2>
            <span className="fine mut">
              {started} demo{started === 1 ? '' : 's'} · dark = needed a person
            </span>
          </div>
          <div className="mm-bars" role="img" aria-label={`${started} demos in the last 14 days`}>
            {data.byDay.map((d) => (
              <div className="mm-bar" key={d.date} title={`${d.date}: ${d.demos} demos, ${d.humanAssisted} with a person`}>
                {d.humanAssisted > 0 && <i className="h" style={{ height: `${(d.humanAssisted / maxDay) * 100}%` }} />}
                <i style={{ height: `${((d.demos - d.humanAssisted) / maxDay) * 100}%`, opacity: d.demos ? 1 : 0.25 }} />
                <em>{d.date.slice(8)}</em>
              </div>
            ))}
          </div>
        </section>

        <section className="card b4" aria-labelledby="e-h">
          <h2 id="e-h" className="h3" style={{ marginBottom: 10 }}>
            Experts pulled in
          </h2>
          {data.experts.length === 0 ? (
            <p className="cap mut">Nobody has been pulled into a demo yet.</p>
          ) : (
            <ul className="mm-feed" style={{ padding: 0 }}>
              {data.experts.map((x) => (
                <li key={x.member.id} style={{ alignItems: 'center' }}>
                  <Avatar name={x.member.name} size={30} />
                  <span style={{ flex: 1 }}>
                    <b>{x.member.name}</b> <span className="fine mut">{roleName(x.member.role)}</span>
                  </span>
                  <span className="fine">
                    {x.handoffs} handoff{x.handoffs > 1 ? 's' : ''} · {x.resolved} handed back
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card b4" aria-labelledby="t-h">
          <h2 id="t-h" className="h3" style={{ marginBottom: 10 }}>
            Why people asked for a person
          </h2>
          {data.topics.length === 0 ? (
            <p className="cap mut">No handoff requests yet.</p>
          ) : (
            <div className="mm-stack" style={{ gap: 10 }}>
              {data.topics.map((x) => (
                <div key={x.category}>
                  <div className="row" style={{ justifyContent: 'space-between', fontSize: 14 }}>
                    <span>{sentence(x.category)}</span>
                    <b>{x.count}</b>
                  </div>
                  <div className="mm-meter">
                    <i style={{ width: `${(x.count / maxTopic) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card b4" aria-labelledby="c-h">
          <h2 id="c-h" className="h3" style={{ marginBottom: 10 }}>
            Clients
          </h2>
          {data.clients.length === 0 ? (
            <p className="cap mut">No clients yet.</p>
          ) : (
            <ul className="mm-feed" style={{ padding: 0 }}>
              {data.clients.map((c) => (
                <li key={c.name + (c.company ?? '')} style={{ alignItems: 'center' }}>
                  <Avatar name={c.name} size={28} />
                  <span style={{ flex: 1 }}>
                    {c.name} <span className="fine mut">{c.company ?? ''}</span>
                  </span>
                  <span className="fine">
                    {c.demos} demo{c.demos > 1 ? 's' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card b7" aria-labelledby="r-h">
          <div className="mm-cardhead">
            <h2 id="r-h" className="h3">
              Recent activity
            </h2>
            <Link to="/admin/analytics/calls" className="link sm">
              All calls
            </Link>
          </div>
          {data.recent.length === 0 ? (
            <p className="cap mut">Nothing has happened yet.</p>
          ) : (
            <ul className="mm-feed" style={{ padding: 0 }}>
              {data.recent.map((x, i) => (
                <li key={`${x.sessionId}-${x.kind}-${i}`}>
                  <time dateTime={x.at}>{shortTime(x.at)}</time>
                  <Link to={`/admin/analytics/calls/${x.sessionId}`}>{x.text}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card b5" aria-labelledby="n-h">
          <h2 id="n-h" className="h3" style={{ marginBottom: 10 }}>
            Next actions
          </h2>
          {data.nextActions.length === 0 ? (
            <p className="cap mut">Nothing to follow up. Unanswered questions and missed handoffs show up here.</p>
          ) : (
            <ul className="mm-feed" style={{ padding: 0 }}>
              {data.nextActions.map((x, i) => (
                <li key={`${x.sessionId}-${i}`}>
                  <Link to={`/admin/analytics/calls/${x.sessionId}`}>
                    <b>{x.prospectName}</b>: {x.reason}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}

/** Admin → Analytics overview. Every number comes from stored demos; empty states when there's no data. */
export default function AnalyticsOverviewPage() {
  const overview = useLoad((s) => getOverview(s), [])
  return (
    <>
      <PageHead title="Overview" sub="How MetaMate’s demos are going, from what actually happened in each call." />
      {overview.state.status === 'loading' && <PageLoading />}
      {overview.state.status === 'error' && <ErrorNote title="Couldn’t load analytics" message={overview.state.message} />}
      {overview.state.status === 'ready' &&
        (overview.state.data.totals.demos === 0 ? (
          <EmptyState icon={<BarChart3 size={22} />} title="No demos yet">
            Run or schedule a demo and its numbers appear here.
          </EmptyState>
        ) : (
          <Body data={overview.state.data} />
        ))}
    </>
  )
}
