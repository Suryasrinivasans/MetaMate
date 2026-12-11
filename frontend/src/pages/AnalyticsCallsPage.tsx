import { Link, useSearchParams } from 'react-router'
import { RefreshCw } from 'lucide-react'
import type { DemoSessionSummary } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { AnalyticsHeader, Avatar, OperatorKeyHint, Panel } from '@/components/analytics/AnalyticsUi'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SESSION_STATUS_LABELS, formatDuration, formatShortDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAnalyticsOverview } from '@/hooks/useAnalyticsOverview'

const FILTERS = {
  all: { label: 'All', test: () => true },
  human: { label: 'Human assisted', test: (s: DemoSessionSummary) => s.humanAssisted },
  unanswered: { label: 'Unanswered questions', test: (s: DemoSessionSummary) => s.unansweredCount > 0 },
  'follow-up': { label: 'Follow-up booked', test: (s: DemoSessionSummary) => s.followUpBooked },
} as const
type FilterKey = keyof typeof FILTERS

function statusVariant(status: DemoSessionSummary['session']['status']): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'COMPLETED') return 'secondary'
  if (status === 'FAILED') return 'destructive'
  if (status === 'IN_PROGRESS' || status === 'ESCALATING') return 'default'
  return 'outline'
}

/** Every recent demo (newest first, up to 50) with the recorded facts; opens each demo's report. */
export default function AnalyticsCallsPage() {
  const { state, refresh } = useAnalyticsOverview()
  const [params, setParams] = useSearchParams()
  const filter: FilterKey = (params.get('filter') as FilterKey | null) && params.get('filter')! in FILTERS ? (params.get('filter') as FilterKey) : 'all'

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Calls"
        subtitle="Every recent demo, newest first."
        actions={
          <Button variant="outline" size="sm" onClick={refresh} disabled={state.kind === 'loading'}>
            <RefreshCw className="size-3.5" aria-hidden="true" /> Refresh
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter calls">
        {(Object.keys(FILTERS) as FilterKey[]).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={filter === key ? 'default' : 'outline'}
            className="rounded-full"
            aria-pressed={filter === key}
            onClick={() => setParams(key === 'all' ? {} : { filter: key }, { replace: true })}
          >
            {FILTERS[key].label}
          </Button>
        ))}
      </div>

      {state.kind === 'loading' && <LoadingSpinner label="Loading calls…" />}
      {state.kind === 'error' && (
        <ErrorMessage title="Couldn't load calls" message={state.message} onRetry={refresh}>
          {state.needsKey && <OperatorKeyHint />}
        </ErrorMessage>
      )}
      {state.kind === 'ready' && <CallsTable sessions={state.overview.sessions.filter(FILTERS[filter].test)} />}
    </div>
  )
}

function CallsTable({ sessions }: { sessions: DemoSessionSummary[] }) {
  if (sessions.length === 0) return <Panel><p className="text-sm text-muted-foreground">No demos match this filter.</p></Panel>
  return (
    <Panel className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-medium">Prospect</th>
            <th className="px-4 py-3 font-medium">Product</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">When</th>
            <th className="px-4 py-3 font-medium">Duration</th>
            <th className="px-4 py-3 font-medium">Hand-offs</th>
            <th className="px-4 py-3"><span className="sr-only">Report</span></th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => {
            const ended = s.session.status === 'COMPLETED' || s.session.status === 'FAILED'
            return (
              <tr key={s.session.id} className="border-b last:border-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={s.prospect.name} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{s.prospect.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{s.prospect.company ?? '—'}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">{s.productName}</td>
                <td className="px-4 py-3">
                  <Badge variant={statusVariant(s.session.status)}>{SESSION_STATUS_LABELS[s.session.status]}</Badge>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatShortDateTime(s.session.startedAt ?? s.session.createdAt)}</td>
                <td className="px-4 py-3">{s.durationSeconds ? formatDuration(s.durationSeconds) : '—'}</td>
                <td className="px-4 py-3 text-xs">
                  {s.escalationCount === 0 ? (
                    <span className="text-muted-foreground">None</span>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      <span>{s.escalationCount} requested</span>
                      {s.humanAssisted && <span className="rounded bg-blue-50 px-1.5 text-blue-800 dark:bg-blue-950 dark:text-blue-200">expert joined</span>}
                      {s.unansweredCount > 0 && <span className="rounded bg-amber-50 px-1.5 text-amber-800 dark:bg-amber-950 dark:text-amber-200">{s.unansweredCount} unanswered</span>}
                      {s.followUpBooked && <span className="rounded bg-emerald-50 px-1.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">follow-up</span>}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {ended && (s.session.startedAt || s.analyticsReady) ? (
                    <Link to={`/analytics/sessions/${s.session.id}`} className={cn('whitespace-nowrap text-sm font-medium text-orange-700 hover:underline dark:text-orange-400')}>
                      {s.analyticsReady ? 'Insights →' : 'Generate insights →'}
                    </Link>
                  ) : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}
