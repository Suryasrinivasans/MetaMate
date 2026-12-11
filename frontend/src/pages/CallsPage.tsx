import { useState } from 'react'
import { useNavigate } from 'react-router'
import { List } from 'lucide-react'
import type { DemoListItem } from '@metamate/shared'
import { SessionStatusPill } from '@/components/mm/status'
import { EmptyState, ErrorNote, PageHead, PageLoading, Pill, Seg } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime } from '@/lib/format'
import { listDemos } from '@/services/directoryApi'

type Filter = 'all' | 'live' | 'done' | 'upcoming' | 'handoff'
const MATCH: Record<Filter, (d: DemoListItem) => boolean> = {
  all: () => true,
  live: (d) => d.session.status === 'IN_PROGRESS' || d.session.status === 'ESCALATING',
  done: (d) => d.session.status === 'COMPLETED' || d.session.status === 'FAILED',
  upcoming: (d) => d.session.status === 'READY',
  handoff: (d) => d.escalations.length > 0,
}

/** Admin → Analytics → Calls: every demo, filterable; opens the call report. */
export default function CallsPage() {
  const navigate = useNavigate()
  const demos = useLoad((s) => listDemos(s), [])
  const [filter, setFilter] = useState<Filter>('all')
  const all = demos.state.status === 'ready' ? demos.state.data : []
  const rows = all.filter(MATCH[filter])
  const count = (f: Filter) => all.filter(MATCH[f]).length

  return (
    <>
      <PageHead title="Calls" sub="Every demo MetaMate has run or has booked. Open one for its full report." />
      <div style={{ marginBottom: 16 }}>
        <Seg
          label="Filter calls"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All · ${count('all')}` },
            { value: 'live', label: `Live · ${count('live')}` },
            { value: 'done', label: `Finished · ${count('done')}` },
            { value: 'upcoming', label: `Upcoming · ${count('upcoming')}` },
            { value: 'handoff', label: `With handoff · ${count('handoff')}` },
          ]}
        />
      </div>
      {demos.state.status === 'loading' && <PageLoading />}
      {demos.state.status === 'error' && <ErrorNote message={demos.state.message} />}
      {demos.state.status === 'ready' &&
        (rows.length === 0 ? (
          <EmptyState icon={<List size={22} />} title="No calls here" />
        ) : (
          <div className="mm-tablewrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Product</th>
                  <th>When</th>
                  <th>Handoffs</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.session.id} className="click" tabIndex={0} onClick={() => navigate(`/admin/analytics/calls/${d.session.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/admin/analytics/calls/${d.session.id}`)}>
                    <td>
                      <b>{d.prospect.name}</b>
                      <div className="fine mut">{d.prospect.company ?? d.prospect.email}</div>
                    </td>
                    <td>{d.productName}</td>
                    <td>{formatDateTime(d.session.startedAt ?? d.session.scheduledFor ?? d.session.createdAt)}</td>
                    <td>
                      {d.escalations.length === 0 ? (
                        <span className="mut">None</span>
                      ) : (
                        d.escalations.map((e) => (
                          <Pill key={e.id} tone={e.status === 'UNAVAILABLE' ? 'warn' : 'blue'}>
                            {e.assignee?.name ?? (e.status === 'UNAVAILABLE' ? 'Nobody free' : 'Requested')}
                          </Pill>
                        ))
                      )}
                    </td>
                    <td>
                      <SessionStatusPill status={d.session.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </>
  )
}
