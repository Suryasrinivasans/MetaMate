import { useState } from 'react'
import { useNavigate } from 'react-router'
import { BellRing, CalendarDays, History } from 'lucide-react'
import type { AvailabilityStatus, DemoListItem, PendingHandoff } from '@metamate/shared'
import { Avatar } from '@/components/mm/Orb'
import { SessionStatusPill } from '@/components/mm/status'
import { EmptyState, ErrorNote, PageHead, PageLoading, Seg, useToast } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime } from '@/lib/format'
import { saveJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { issueHandoffJoinKey } from '@/services/demoSessionApi'
import { getMe, listDemos, listMyHandoffs, setMyAvailability } from '@/services/directoryApi'

const HANDOFF_POLL_MS = 4000

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function HandoffBanner({ handoff }: { handoff: PendingHandoff }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [joining, setJoining] = useState(false)
  async function join() {
    setJoining(true)
    try {
      const { sessionId, joinKey } = await issueHandoffJoinKey(handoff.escalation.id)
      saveJoinKey(sessionId, joinKey)
      const state: DemoRoomEntryState = { autoJoin: true, productName: handoff.productName }
      navigate(`/demo/${sessionId}`, { state })
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not open the call.')
      setJoining(false)
    }
  }
  return (
    <div className="mm-handoff" role="alert">
      <BellRing size={20} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="t17s" style={{ fontSize: 15 }}>
          {handoff.prospect.name}
          {handoff.prospect.company ? ` (${handoff.prospect.company})` : ''} needs you in the {handoff.productName} demo
        </div>
        <div className="fine mut">“{handoff.escalation.question}”</div>
      </div>
      <button type="button" className="ghost" disabled title="Coming soon" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>
        Snooze
      </button>
      <button type="button" className="ghost" disabled title="Coming soon" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>
        Decline
      </button>
      <button type="button" className="btn" onClick={() => void join()} disabled={joining}>
        {joining ? 'Opening…' : 'Join now'}
      </button>
    </div>
  )
}

function DemoRows({ items, onOpen }: { items: DemoListItem[]; onOpen: (id: string) => void }) {
  return (
    <div className="mm-tablewrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Client</th>
            <th>Product</th>
            <th>When</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((d) => (
            <tr key={d.session.id} className="click" onClick={() => onOpen(d.session.id)}>
              <td>
                <span className="row" style={{ gap: 10 }}>
                  <Avatar name={d.prospect.name} size={30} />
                  <span>
                    <b>{d.prospect.name}</b>
                    <span className="fine mut" style={{ display: 'block' }}>
                      {d.prospect.company ?? ''}
                    </span>
                  </span>
                </span>
              </td>
              <td>{d.productName}</td>
              <td>{formatDateTime(d.session.scheduledFor ?? d.session.startedAt ?? d.session.createdAt)}</td>
              <td>
                <SessionStatusPill status={d.session.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Support: own status, live handoff requests, and only the demos they take part in. */
export default function SupportDashboardPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const me = useLoad((s) => getMe(s), [])
  const handoffs = useLoad((s) => listMyHandoffs(s), [], HANDOFF_POLL_MS)
  const demos = useLoad((s) => listDemos(s), [])
  const [saving, setSaving] = useState(false)

  async function changeAvailability(status: AvailabilityStatus) {
    if (me.state.status !== 'ready' || !me.state.data.teamMember) return
    setSaving(true)
    try {
      const teamMember = await setMyAvailability(status)
      me.set({ ...me.state.data, teamMember })
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not change your status.')
    } finally {
      setSaving(false)
    }
  }

  if (me.state.status === 'loading') return <PageLoading />
  if (me.state.status === 'error') return <ErrorNote message={me.state.message} />
  const { user, teamMember } = me.state.data
  const all = demos.state.status === 'ready' ? demos.state.data : []
  const upcoming = all.filter((d) => d.session.status === 'READY' || d.session.status === 'IN_PROGRESS' || d.session.status === 'ESCALATING')
  const past = all.filter((d) => d.session.status === 'COMPLETED' || d.session.status === 'FAILED')

  return (
    <>
      <PageHead
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        sub="MetaMate runs the demos. You’re pulled in only when a prospect asks for a person."
        actions={
          teamMember && (
            <Seg
              label="Your status"
              value={teamMember.availabilityStatus}
              onChange={(v) => !saving && void changeAvailability(v)}
              options={[
                { value: 'AVAILABLE', label: 'Available' },
                { value: 'BUSY', label: 'In a meeting' },
                { value: 'OFFLINE', label: 'Offline' },
              ]}
            />
          )
        }
      />
      <div className="mm-stack">
        {handoffs.state.status === 'ready' && handoffs.state.data.map((h) => <HandoffBanner key={h.escalation.id} handoff={h} />)}
        {!teamMember && <p className="mm-note">Your account isn’t linked to a team record, so you won’t receive handoffs. Ask an admin.</p>}

        <section aria-labelledby="up-h">
          <h2 id="up-h" className="h3" style={{ marginBottom: 10 }}>
            Upcoming and live
          </h2>
          {demos.state.status === 'loading' && <PageLoading />}
          {demos.state.status === 'error' && <ErrorNote message={demos.state.message} />}
          {demos.state.status === 'ready' &&
            (upcoming.length === 0 ? (
              <EmptyState icon={<CalendarDays size={20} />} title="Nothing on your calendar">
                When an admin puts you on standby for a demo, it shows up here.
              </EmptyState>
            ) : (
              <DemoRows items={upcoming} onOpen={(id) => navigate(`/support/calls/${id}`)} />
            ))}
        </section>
        <section aria-labelledby="past-h">
          <h2 id="past-h" className="h3" style={{ marginBottom: 10 }}>
            Past demos
          </h2>
          {demos.state.status === 'ready' &&
            (past.length === 0 ? (
              <EmptyState icon={<History size={20} />} title="No past demos yet" />
            ) : (
              <DemoRows items={past} onOpen={(id) => navigate(`/support/calls/${id}`)} />
            ))}
        </section>
        <p className="fine mut">A personal calendar view for teammates is coming soon.</p>
      </div>
    </>
  )
}
