import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { CallReport } from '@metamate/shared'
import { AnalyticsOverviewPage } from '@/admin/analytics/AnalyticsOverviewPage'
import { CallsPage } from '@/admin/analytics/CallsPage'
import { CallDetailPage, type CallDetail } from '@/admin/analytics/CallDetailPage'
import type { CallRow, FeedItem } from '@/admin/analytics/types'
import { Toast } from '@/common/components/Toast'
import { useLoad } from '@/hooks/useLoad'
import { generateReport, getCallReport, getOverview } from '@/services/analyticsApi'
import { listDemos } from '@/services/directoryApi'
import { categoryLabel, categoryPhrase, errorText, roleLabel } from '@/routes/adapters'
import { productTone } from './data'

const clampRating = (n: number | null | undefined): 0 | 1 | 2 | 3 | 4 | 5 => (n && n >= 1 && n <= 5 ? (Math.round(n) as 1 | 2 | 3 | 4 | 5) : 0)
const prettyOutcome = (o: string) => {
  const t = o.replace(/_/g, ' ').toLowerCase().trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}
function ago(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (min < 60) return `${Math.max(1, min)} min ago`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

/** /admin/analytics: computed from stored data only (GET /api/analytics/overview). */
export function AnalyticsOverviewRoute() {
  const navigate = useNavigate()
  const { state, reload } = useLoad((s) => getOverview(s), [])
  const o = state.status === 'ready' ? state.data : null
  const t = o?.totals
  const feed: FeedItem[] = o
    ? o.recent.map((r, i) => ({ id: `${r.sessionId}-${i}`, kind: r.kind === 'handoff' ? 'human' : r.kind === 'feedback' ? 'warn' : 'done', title: r.text, detail: '', when: ago(r.at), callId: r.sessionId }))
    : []
  return (
    <AnalyticsOverviewPage
      tab="overview"
      onTabChange={(tab) => tab === 'calls' && navigate('/admin/analytics/calls')}
      kpis={
        t
          ? {
              demos: t.demos,
              avgMinutes: t.avgDurationSeconds === null ? 0 : Math.round(t.avgDurationSeconds / 60),
              // Same denominator as the page's legend (demos − humanAssisted), so the gauge and legend agree.
              selfServedPct: t.demos ? Math.round(((t.demos - Math.min(t.humanAssisted, t.demos)) / t.demos) * 100) : 0,
              followUps: o.nextActions.length,
              questions: t.questions,
              confusions: t.unanswered,
              humanAssisted: t.humanAssisted,
            }
          : null
      }
      last7Days={o ? o.byDay.slice(-7).map((d) => ({ label: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }), count: d.demos })) : []}
      topics={o ? o.topics.map((x) => ({ label: categoryLabel(x.category), count: x.count })) : []}
      feed={feed}
      loading={state.status === 'loading'}
      error={state.status === 'error' ? state.message : null}
      onRetry={reload}
      onOpenCall={(id) => navigate(`/admin/analytics/calls/${id}`)}
      onOpenCalls={() => navigate('/admin/analytics/calls')}
    />
  )
}

/** /admin/analytics/calls: finished and live demos from GET /api/demo-sessions. */
export function CallsRoute() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const { state, reload } = useLoad((s) => listDemos(s), [])
  const calls: CallRow[] =
    state.status === 'ready'
      ? state.data
          .filter((d) => d.session.startedAt)
          .map((d) => {
            const s = d.session
            const pulled = [...d.escalations].reverse().find((e) => e.assignee && (e.status === 'ACCEPTED' || e.status === 'RESOLVED'))
            return {
              id: s.id,
              at: s.startedAt ?? s.createdAt,
              clientName: d.prospect.name,
              company: d.prospect.company ?? '',
              productName: d.productName,
              durationMin: s.endedAt && s.startedAt ? Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60000)) : 0,
              pulledIn: pulled?.assignee?.name ?? null,
              outcome: s.status === 'COMPLETED' ? 'Completed' : s.status === 'FAILED' ? 'Stopped early' : 'Live now',
              topic: d.escalations[0] ? categoryLabel(d.escalations[0].category) : '—',
              rating: 0,
            }
          })
      : []
  const q = search.trim().toLowerCase()
  return (
    <CallsPage
      tab="calls"
      onTabChange={(tab) => tab === 'overview' && navigate('/admin/analytics')}
      calls={q ? calls.filter((c) => `${c.clientName} ${c.company} ${c.productName}`.toLowerCase().includes(q)) : calls}
      search={search}
      onSearchChange={setSearch}
      loading={state.status === 'loading'}
      error={state.status === 'error' ? state.message : null}
      onRetry={reload}
      onOpen={(id) => navigate(`/admin/analytics/calls/${id}`)}
    />
  )
}

function toCallDetail(r: CallReport, generating: boolean): CallDetail {
  const s = r.session
  const start = Date.parse(s.startedAt ?? s.createdAt)
  const minute = (iso: string | null | undefined) => (iso ? Math.max(0, Math.round((Date.parse(iso) - start) / 60000)) : 0)
  const a = r.analytics
  const durationMin = a ? Math.max(1, Math.round(a.durationSeconds / 60)) : s.endedAt ? Math.max(1, minute(s.endedAt)) : 0
  const joined = [...r.escalations].reverse().find((e) => e.assignee && e.escalation.acceptedAt)
  return {
    id: s.id,
    title: `${r.prospect.name} · ${r.productName}`,
    dateLabel: new Date(s.startedAt ?? s.scheduledFor ?? s.createdAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    productName: r.productName,
    productTone: productTone(s.productId),
    outcome: a?.outcome ? prettyOutcome(a.outcome) : s.status === 'FAILED' ? 'Stopped early' : s.status === 'COMPLETED' ? 'Completed' : 'In progress',
    rating: clampRating(r.feedback?.rating),
    summary: a?.summary ?? (generating ? 'Generating the AI report from the transcript…' : s.endedAt ? 'No report yet.' : 'The report is generated after the demo ends.'),
    nextStep: a ? (a.unansweredQuestions[0] ? `Follow up on: ${a.unansweredQuestions[0]}` : 'No open questions were left.') : '',
    clientName: r.prospect.name,
    clientCompany: r.prospect.company ?? '',
    clientEmail: r.prospect.email,
    durationMin,
    pagesShown: r.pagesShown.length,
    teammate:
      joined && joined.assignee
        ? { name: joined.assignee.name, role: roleLabel(joined.assignee.role), joinedAt: minute(joined.escalation.acceptedAt), leftAt: joined.escalation.resolvedAt ? minute(joined.escalation.resolvedAt) : durationMin, topic: categoryPhrase(joined.escalation.category) }
        : null,
    timeline: r.timeline.map((e) => ({ minute: minute(e.at), label: e.label, by: e.kind === 'handoff' ? ('human' as const) : ('ai' as const) })),
    questions: [
      ...(a?.questionsAsked ?? []).map((text) => ({ text, topic: '', answeredBy: 'ai' as const })),
      ...r.escalations.filter((e) => e.assignee && e.escalation.acceptedAt).map((e) => ({ text: e.escalation.question, topic: categoryLabel(e.escalation.category), answeredBy: 'human' as const })),
    ],
    interests: a?.featuresDemonstrated ?? [],
    confusion: a?.unansweredQuestions ?? [],
  }
}

/** Call detail for Admin (/admin/analytics/calls/:id) and Support (/support/calls/:id; the server only allows their own calls). */
export function CallDetailRoute({ scope }: { scope: 'admin' | 'support' }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [toast, setToast] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const tried = useRef(false)
  const { state, reload } = useLoad((s) => getCallReport(id, s), [id])
  const report = state.status === 'ready' ? state.data : null

  // Admin: an ended call without a report gets one generated once (a real AI call on the stored transcript).
  useEffect(() => {
    if (scope !== 'admin' || !report || report.analytics || !report.session.endedAt || tried.current) return
    tried.current = true
    setGenerating(true)
    generateReport(id)
      .then(() => reload())
      .catch((error: unknown) => setToast(errorText(error, 'The report could not be generated.')))
      .finally(() => setGenerating(false))
  }, [scope, report, id, reload])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(t)
  }, [toast])

  const detail = report ? toCallDetail(report, generating) : null
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => setToast(done)).catch(() => setToast('Could not copy.'))
  const crumbs =
    scope === 'admin'
      ? [{ label: 'Analytics', onClick: () => navigate('/admin/analytics') }, { label: 'Calls', onClick: () => navigate('/admin/analytics/calls') }, { label: detail?.title ?? 'Call' }]
      : [{ label: 'Dashboard', onClick: () => navigate('/support') }, { label: detail?.title ?? 'Call' }]
  return (
    <>
      <CallDetailPage
        call={detail}
        loading={state.status === 'loading'}
        error={state.status === 'error' ? state.message : null}
        onRetry={reload}
        crumbs={crumbs}
        onCopySummary={() => detail && copy(detail.summary, 'Summary copied.')}
        onCopyFollowUp={() => detail && copy(`Hi ${detail.clientName.split(' ')[0]},\n\nThanks for your ${detail.productName} demo. ${detail.nextStep}\n`, 'Follow-up draft copied.')}
        onMarkDone={() => setToast('Tracking follow-ups isn’t available yet.')}
        followUpDone={false}
      />
      <Toast message={toast} tone="info" />
    </>
  )
}
