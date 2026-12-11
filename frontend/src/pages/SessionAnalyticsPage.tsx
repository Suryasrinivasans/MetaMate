import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { AlertTriangle, Clock, HelpCircle, Loader2, MessageSquare, MonitorPlay, Sparkles, UserRound } from 'lucide-react'
import { isTerminalSessionStatus, type DemoAnalytics, type DemoSession } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { Eyebrow, OperatorKeyHint, Panel, PanelTitle } from '@/components/analytics/AnalyticsUi'
import { Button } from '@/components/ui/button'
import { formatDateTime, formatDuration, formatOutcome } from '@/lib/format'
import { loadJoinKey } from '@/lib/joinKeyStore'
import { getSessionAnalytics } from '@/services/analyticsApi'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { getDemoSession } from '@/services/demoSessionApi'
import { getProduct } from '@/services/productApi'

/** Router state from the demo's end screen: the prospect's join key, in memory only. */
export interface SessionAnalyticsEntryState {
  joinKey: string | null
}

/** Must match the backend's labelled fallbacks (analyticsService.ts). */
const AI_UNAVAILABLE = 'AI summary unavailable'
const NO_CONVERSATION = 'No conversation was recorded in this demo.'

/** The first GET after a demo ends starts generation; reports normally appear within a minute. */
const POLL_MS = 4_000
const MAX_WAIT_MS = 120_000

type View =
  | { kind: 'loading' }
  | { kind: 'not-ended'; session: DemoSession }
  | { kind: 'generating'; session: DemoSession; since: number }
  | { kind: 'slow'; session: DemoSession }
  | { kind: 'ready'; session: DemoSession; report: DemoAnalytics }
  | { kind: 'error'; title: string; message: string; needsKey?: boolean }

function errorView(error: unknown): View {
  if (error instanceof ApiClientError) {
    if (error.code === 'NOT_FOUND' || error.code === 'SESSION_NOT_FOUND') return { kind: 'error', title: 'Demo not found', message: 'No demo exists with this ID.' }
    if (error.code === 'INVALID_JOIN_KEY' || error.code === 'OPERATOR_AUTH_REQUIRED' || error.code === 'FORBIDDEN') {
      return { kind: 'error', title: 'Not authorised', message: 'This report is available to the demo\'s participants and to operators.', needsKey: true }
    }
    if (error.code === 'VALIDATION_ERROR' || error.code === 'INVALID_ID') return { kind: 'error', title: 'Invalid link', message: "This link doesn't contain a valid demo ID." }
  }
  return { kind: 'error', title: "Couldn't load the report", message: error instanceof Error ? error.message : 'Please try again.' }
}

/** Post-demo report (GET /api/demo-sessions/:id/analytics). Shows only what the backend recorded. */
export default function SessionAnalyticsPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const [joinKey] = useState(() => (location.state as SessionAnalyticsEntryState | null)?.joinKey ?? loadJoinKey(id))
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [productName, setProductName] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const started = Date.now()

    async function poll(session: DemoSession) {
      try {
        const report = await getSessionAnalytics(id, joinKey, controller.signal)
        setView({ kind: 'ready', session, report })
      } catch (error) {
        if (isAbortError(error)) return
        if (error instanceof ApiClientError && error.code === 'ANALYTICS_NOT_READY') {
          if (Date.now() - started > MAX_WAIT_MS) {
            setView({ kind: 'slow', session })
            return
          }
          setView((current) => (current.kind === 'generating' ? current : { kind: 'generating', session, since: started }))
          timer = setTimeout(() => void poll(session), POLL_MS)
          return
        }
        setView(errorView(error))
      }
    }

    setView({ kind: 'loading' })
    getDemoSession(id, controller.signal)
      .then((session) => {
        getProduct(session.productId, controller.signal).then((p) => setProductName(p.name)).catch(() => undefined)
        if (!isTerminalSessionStatus(session.status)) setView({ kind: 'not-ended', session })
        else void poll(session)
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setView(errorView(error))
      })
    return () => {
      controller.abort()
      if (timer) clearTimeout(timer)
    }
  }, [id, joinKey, attempt])

  const back = (
    <Link to="/analytics/calls" className="text-sm text-muted-foreground hover:text-foreground">
      ← All calls
    </Link>
  )

  if (view.kind === 'loading') return <div className="space-y-4">{back}<LoadingSpinner label="Loading the report…" /></div>
  if (view.kind === 'error') {
    return (
      <div className="space-y-4">
        {back}
        <ErrorMessage title={view.title} message={view.message} onRetry={retry}>
          {view.needsKey && <OperatorKeyHint />}
        </ErrorMessage>
      </div>
    )
  }

  const { session } = view
  const heading = (
    <div>
      {back}
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Demo insights</h1>
      <p className="text-sm text-muted-foreground">
        {productName ?? 'Product demo'} · {formatDateTime(session.startedAt ?? session.createdAt)}
        {session.status === 'FAILED' && ' · ended with an error'}
      </p>
    </div>
  )

  if (view.kind === 'not-ended') {
    return (
      <div className="space-y-6">
        {heading}
        <Panel>
          <p className="font-medium">This demo is still running</p>
          <p className="text-sm text-muted-foreground">The report is generated when the demo ends.</p>
          <Button className="mt-3" variant="outline" onClick={retry}>Check again</Button>
        </Panel>
      </div>
    )
  }
  if (view.kind === 'generating' || view.kind === 'slow') {
    return (
      <div className="space-y-6">
        {heading}
        <Panel className="flex items-start gap-3">
          {view.kind === 'generating' ? <Loader2 className="mt-0.5 size-5 animate-spin text-orange-600" aria-hidden="true" /> : <Clock className="mt-0.5 size-5" aria-hidden="true" />}
          <div aria-live="polite">
            <p className="font-medium">{view.kind === 'generating' ? 'Generating demo insights…' : 'This is taking longer than usual'}</p>
            <p className="text-sm text-muted-foreground">
              {view.kind === 'generating'
                ? 'MetaMate is summarising the recorded conversation. This usually takes under a minute.'
                : 'The report is not ready yet. You can check again in a moment.'}
            </p>
            {view.kind === 'slow' && <Button className="mt-3" variant="outline" onClick={retry}>Check again</Button>}
          </div>
        </Panel>
      </div>
    )
  }

  const { report } = view
  const aiUnavailable = report.summary.startsWith(AI_UNAVAILABLE)
  const noConversation = report.summary === NO_CONVERSATION

  return (
    <div className="space-y-6">
      {heading}

      <div className="rounded-3xl bg-gradient-to-br from-orange-50 via-amber-50 to-rose-100 p-3 dark:from-orange-950/30 dark:via-background dark:to-rose-950/30">
        <div className="grid gap-3 md:grid-cols-4">
          <Stat icon={<Clock className="size-4" />} label="Duration" value={report.durationSeconds > 0 ? formatDuration(report.durationSeconds) : '—'} />
          <Stat icon={<MessageSquare className="size-4" />} label="Prospect questions" value={String(report.questionsAsked.length)} />
          <Stat icon={<UserRound className="size-4" />} label="Escalations" value={String(report.escalationCount)} />
          <Stat icon={<HelpCircle className="size-4" />} label="Unanswered" value={String(report.unansweredQuestions.length)} />
        </div>
        <Panel className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Eyebrow className="flex items-center gap-1.5">
              <Sparkles className="size-3.5" aria-hidden="true" /> Summary
            </Eyebrow>
            {report.outcome && <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-900 dark:bg-orange-950 dark:text-orange-200">Outcome: {formatOutcome(report.outcome)}</span>}
          </div>
          {aiUnavailable ? (
            <p className="mt-2 flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>The AI summary is unavailable for this demo. The figures and lists below are the recorded facts.</span>
            </p>
          ) : (
            <p className="mt-2 text-base leading-relaxed">{report.summary}</p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Generated {formatDateTime(report.generatedAt)}</p>
        </Panel>
      </div>

      {noConversation ? (
        <Panel>
          <p className="text-sm text-muted-foreground">The prospect didn't say anything in this demo, so there are no questions or feedback to show.</p>
        </Panel>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <ListPanel title="Prospect questions" items={report.questionsAsked} empty="No questions were recorded." />
          <ListPanel title="Unanswered questions" items={report.unansweredQuestions} empty="Every question was answered or handed to a teammate." warn />
          <ListPanel title="Pages and features shown" icon={<MonitorPlay className="size-4" aria-hidden="true" />} items={report.featuresDemonstrated} empty="The agent didn't open any product pages." />
          <ListPanel title="Product feedback" items={report.productFeedback} empty={aiUnavailable ? 'Needs the AI summary.' : 'No feedback was given.'} />
        </div>
      )}
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Panel>
      <Eyebrow className="flex items-center gap-1.5">
        <span aria-hidden="true">{icon}</span>
        {label}
      </Eyebrow>
      <p className="mt-2 text-3xl font-bold tracking-tight">{value}</p>
    </Panel>
  )
}

function ListPanel({ title, items, empty, icon, warn }: { title: string; items: string[]; empty: string; icon?: React.ReactNode; warn?: boolean }) {
  return (
    <Panel>
      <PanelTitle aside={items.length > 0 ? String(items.length) : undefined}>
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
      </PanelTitle>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((item, i) => (
            <li key={`${i}-${item}`} className="flex gap-2">
              {warn ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="Unanswered" /> : <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-orange-500" />}
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
