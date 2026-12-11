import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { PendingHandoff } from '@metamate/shared'
import { SupportDashboardPage, type PastDemo, type SupportTab } from '@/support/SupportDashboardPage'
import type { HandoffBriefData } from '@/meeting/components/HandoffBrief'
import { Toast } from '@/common/components/Toast'
import { useLoad } from '@/hooks/useLoad'
import { saveJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { issueHandoffJoinKey } from '@/services/demoSessionApi'
import { listDemos, listMyHandoffs, setMyAvailability } from '@/services/directoryApi'
import { useStaffUser } from '@/services/authStore'
import { categoryLabel, categoryPhrase, errorText, firstName, fromAvailability, roleLabel, toAvailability } from '@/routes/adapters'
import { toDemoSummary } from '@/routes/admin/data'
import { useSupportOutlet } from '@/routes/shells'

const HANDOFF_POLL_MS = 4000

/** The pull-in request as the dashboard knows it (the full brief with transcript opens with the call link). */
function pendingBrief(h: PendingHandoff): HandoffBriefData {
  return {
    clientName: h.prospect.name,
    company: h.prospect.company ?? '',
    productName: h.productName,
    topic: categoryPhrase(h.escalation.category),
    triggerQuestion: h.escalation.question,
    covered: [],
    caresAbout: [h.escalation.reason].filter(Boolean),
    transcript: [],
  }
}

/** /support: the delivered SupportDashboardPage with the caller's own data only (the server scopes it). */
export default function SupportDashboardRoute() {
  const navigate = useNavigate()
  const user = useStaffUser()
  const { me, meError, reloadMe, setMe } = useSupportOutlet()
  const [tab, setTab] = useState<SupportTab>('upcoming')
  const [accepting, setAccepting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const demos = useLoad((s) => listDemos(s), [])
  const handoffs = useLoad((s) => listMyHandoffs(s), [], HANDOFF_POLL_MS)

  const pending = handoffs.state.status === 'ready' ? handoffs.state.data[0] ?? null : null
  const list = demos.state.status === 'ready' ? demos.state.data : []
  const upcoming = list.filter((d) => !['COMPLETED', 'FAILED'].includes(d.session.status)).map(toDemoSummary)
  const past: PastDemo[] = list
    .filter((d) => ['COMPLETED', 'FAILED'].includes(d.session.status))
    .map((d) => {
      const summary = toDemoSummary(d)
      return {
        id: d.session.id,
        demo: summary,
        outcome: d.session.status === 'FAILED' ? 'Stopped early' : 'Completed',
        summary: d.escalations.length ? `${d.escalations.length} hand-off${d.escalations.length === 1 ? '' : 's'} · ${d.escalations.map((e) => categoryLabel(e.category)).join(', ')}` : 'MetaMate handled it alone',
        durationLabel: `${summary.durationMin} min`,
        pulledInName: summary.pulledIn?.name ?? null,
        hasAnalytics: d.session.status === 'COMPLETED',
      }
    })

  async function accept() {
    if (!pending || accepting) return
    setAccepting(true)
    try {
      const { sessionId, joinKey } = await issueHandoffJoinKey(pending.escalation.id)
      saveJoinKey(sessionId, joinKey)
      const entry: DemoRoomEntryState = { autoJoin: true, productName: pending.productName }
      navigate(`/demo/${sessionId}`, { state: entry })
    } catch (error) {
      setToast(errorText(error, 'Could not open the call.'))
      setAccepting(false)
    }
  }

  const member = me?.teamMember
  const name = member?.name ?? user?.name ?? ''
  return (
    <>
      <SupportDashboardPage
        user={{ id: member?.id ?? '', firstName: firstName(name), fullName: name, role: member ? roleLabel(member.role) : 'Support', status: member ? toAvailability(member.availabilityStatus) : 'offline' }}
        onChangeStatus={(s) =>
          void setMyAvailability(fromAvailability(s))
            .then((teamMember) => me && setMe({ ...me, teamMember }))
            .catch((error: unknown) => setToast(errorText(error, 'Could not change your status.')))
        }
        handoff={pending ? { state: pending.escalation.status === 'ACCEPTED' ? 'joined' : 'pending', brief: pendingBrief(pending) } : null}
        onAccept={() => void accept()}
        onSnooze={() => setToast('Snooze isn’t available yet. Set yourself to Busy to stop new requests.')}
        onDecline={() => setToast('Decline isn’t available yet. If you can’t join, MetaMate offers the client a follow-up after the timeout.')}
        accepting={accepting}
        tab={tab}
        onTabChange={setTab}
        upcoming={upcoming}
        past={past}
        loading={demos.state.status === 'loading' || (!me && !meError)}
        error={demos.state.status === 'error' ? demos.state.message : meError}
        onRetry={() => {
          demos.reload()
          reloadMe()
        }}
        onOpenDemo={(id) => navigate(`/support/calls/${id}`)}
        onOpenCall={(id) => navigate(`/support/calls/${id}`)}
      />
      <Toast message={toast} tone="info" />
    </>
  )
}
