import { Link } from 'react-router'
import { AlertTriangle, ArrowRight, Check, ChevronRight, CircleX, HelpCircle, MessageSquare, RefreshCw, Send, UserRound, Users } from 'lucide-react'
import type { AnalyticsActivity, AnalyticsOverview } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { AnalyticsHeader, Avatar, Eyebrow, OperatorKeyHint, Panel, PanelTitle } from '@/components/analytics/AnalyticsUi'
import { Button } from '@/components/ui/button'
import { ESCALATION_CATEGORY_LABELS, TEAM_ROLE_LABELS, formatShortDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAnalyticsOverview } from '@/hooks/useAnalyticsOverview'

/**
 * Operator analytics overview (layout: designs/image.png). Every number is counted by the backend from
 * recorded sessions, escalations and stored reports (GET /api/analytics/overview); nothing is estimated.
 * Series colours (validated): MetaMate-only #ea580c, human-assisted #2563eb.
 */
export default function AnalyticsOverviewPage() {
  const { state, refresh } = useAnalyticsOverview()

  const refreshButton = (
    <Button variant="outline" size="sm" onClick={refresh} disabled={state.kind === 'loading' || (state.kind === 'ready' && state.refreshing)}>
      <RefreshCw className={cn('size-3.5', state.kind === 'ready' && state.refreshing && 'animate-spin')} aria-hidden="true" /> Refresh
    </Button>
  )

  return (
    <div className="space-y-6">
      <AnalyticsHeader title="Overview" subtitle="How demos are going across every product." actions={refreshButton} />
      {state.kind === 'loading' && <LoadingSpinner label="Loading analytics…" />}
      {state.kind === 'error' && (
        <ErrorMessage title="Couldn't load analytics" message={state.message} onRetry={refresh}>
          {state.needsKey && <OperatorKeyHint />}
        </ErrorMessage>
      )}
      {state.kind === 'ready' && <Overview overview={state.overview} />}
    </div>
  )
}

function Overview({ overview }: { overview: AnalyticsOverview }) {
  const latest = overview.sessions.find((s) => s.session.startedAt) ?? null
  return (
    <>
      <div className="rounded-3xl bg-gradient-to-br from-orange-50 via-amber-50 to-rose-100 p-3 dark:from-orange-950/30 dark:via-background dark:to-rose-950/30">
        <div className="grid gap-3 lg:grid-cols-[13rem_1fr_14rem]">
          <div className="grid gap-3">
            <DemosRunCard overview={overview} />
            <DurationCard overview={overview} />
          </div>
          <SelfServedGauge overview={overview} />
          <ActivityCard activity={overview.activity} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel>
          <PanelTitle aside={overview.clients.length}>Clients</PanelTitle>
          {overview.clients.length === 0 ? (
            <Empty>No demos have run yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {overview.clients.map((client, i) => (
                <li key={`${client.name}-${i}`} className="flex items-center gap-2.5">
                  <Avatar name={client.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{client.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{client.company ?? '—'}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {client.demos} {client.demos === 1 ? 'demo' : 'demos'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelTitle>Experts pulled in</PanelTitle>
          {overview.experts.length === 0 ? (
            <Empty>No team members yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {overview.experts.map(({ teamMember, handoffs }) => (
                <li key={teamMember.id} className="flex items-center gap-2.5">
                  <Avatar name={teamMember.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{teamMember.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{TEAM_ROLE_LABELS[teamMember.role]}</p>
                  </div>
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium" title={`Joined ${handoffs} demo hand-off(s)`}>
                    {handoffs}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Counts hand-offs where the expert actually joined the call.</p>
        </Panel>

        <TopicsCard overview={overview} />

        <Panel>
          <PanelTitle>Next actions</PanelTitle>
          <ul className="space-y-2">
            <ActionRow to="/analytics/calls?filter=follow-up" tone="emerald" icon={<Send className="size-4" />} text={`${overview.followUpsBooked} follow-up${overview.followUpsBooked === 1 ? '' : 's'} booked`} />
            <ActionRow to="/analytics/calls?filter=unanswered" tone="amber" icon={<AlertTriangle className="size-4" />} text={`${overview.unansweredQuestions} unanswered question${overview.unansweredQuestions === 1 ? '' : 's'} to review`} />
            <ActionRow to="/analytics/calls?filter=human" tone="dark" icon={<Users className="size-4" />} text={`${overview.humanAssisted} human-assisted demo${overview.humanAssisted === 1 ? '' : 's'} to review`} />
          </ul>
        </Panel>
      </div>

      <Panel className="flex flex-wrap items-center justify-between gap-3 py-3">
        <p className="text-sm text-muted-foreground">
          {latest ? (
            <>
              Latest demo · <span className="font-medium text-foreground">{latest.prospect.name}</span> · {latest.productName} ·{' '}
              <span className="font-medium text-foreground">{formatShortDateTime(latest.session.startedAt!)}</span>
            </>
          ) : (
            'No demos have run yet.'
          )}
        </p>
        <Button asChild className="rounded-full bg-orange-600 text-white hover:bg-orange-700">
          <Link to="/analytics/calls">
            View all calls <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </Panel>
    </>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}

function DemosRunCard({ overview }: { overview: AnalyticsOverview }) {
  const max = Math.max(1, ...overview.demosLast7Days.map((d) => d.count))
  const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  return (
    <Panel>
      <Eyebrow>Demos run</Eyebrow>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-4xl font-bold tracking-tight">{overview.demosRun}</span>
        <span className="text-xs text-muted-foreground">all time</span>
      </p>
      <div className="mt-3 flex h-10 items-end gap-1.5" role="img" aria-label={`Demos started in the last 7 days: ${overview.demosLast7Days.map((d) => `${dayLabel(d.date)} ${d.count}`).join(', ')}`}>
        {overview.demosLast7Days.map((day, i) => {
          const today = i === overview.demosLast7Days.length - 1
          return (
            <div key={day.date} className="group relative flex h-full flex-1 items-end" title={`${dayLabel(day.date)}: ${day.count} demo${day.count === 1 ? '' : 's'}`}>
              <div
                className={cn('w-full rounded-t-[4px]', day.count === 0 ? 'h-0.5 bg-muted-foreground/25' : today ? 'bg-orange-600' : 'bg-orange-200 dark:bg-orange-900')}
                style={day.count === 0 ? undefined : { height: `${Math.max(12, (day.count / max) * 100)}%` }}
              />
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Last 7 days (UTC)</p>
    </Panel>
  )
}

function DurationCard({ overview }: { overview: AnalyticsOverview }) {
  const minutes = overview.avgDurationSeconds === null ? null : overview.avgDurationSeconds / 60
  return (
    <Panel>
      <Eyebrow>Avg. duration</Eyebrow>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="text-4xl font-bold tracking-tight">{minutes === null ? '—' : minutes < 1 ? '<1' : Math.round(minutes)}</span>
        {minutes !== null && <span className="text-xs text-muted-foreground">min</span>}
      </p>
      <ul className="mt-3 space-y-1.5 text-sm">
        <Pill tone="emerald" icon={<Send className="size-3.5" />} label="follow-ups booked" value={overview.followUpsBooked} />
        <Pill tone="rose" icon={<MessageSquare className="size-3.5" />} label="questions" value={overview.questionsAsked} />
        <Pill tone="amber" icon={<HelpCircle className="size-3.5" />} label="unanswered" value={overview.unansweredQuestions} />
      </ul>
    </Panel>
  )
}

const PILL_TONES = {
  emerald: 'bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100',
  rose: 'bg-rose-50 text-rose-950 dark:bg-rose-950/40 dark:text-rose-100',
  amber: 'bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100',
} as const

function Pill({ tone, icon, label, value }: { tone: keyof typeof PILL_TONES; icon: React.ReactNode; label: string; value: number }) {
  return (
    <li className={cn('flex items-center justify-between rounded-lg px-2.5 py-1.5', PILL_TONES[tone])}>
      <span className="flex items-center gap-2">
        <span aria-hidden="true">{icon}</span>
        {label}
      </span>
      <span className="font-semibold">{value}</span>
    </li>
  )
}

/** Semicircle gauge: share of finished demos that MetaMate handled without an expert joining. */
function SelfServedGauge({ overview }: { overview: AnalyticsOverview }) {
  const total = overview.endedDemos
  const share = total > 0 ? overview.metamateOnly / total : null
  const ticks = 48
  const cx = 200
  const cy = 200
  const point = (angle: number, r: number) => [cx + r * Math.cos(angle), cy - r * Math.sin(angle)] as const
  const markerAngle = Math.PI * (1 - (share ?? 0))
  const [mx, my] = point(markerAngle, 120)

  return (
    <Panel className="flex flex-col">
      <Eyebrow>Handled by MetaMate</Eyebrow>
      <div className="flex flex-1 items-center justify-center py-2">
        <svg viewBox="0 0 400 230" className="w-full max-w-md" role="img" aria-label={share === null ? 'No finished demos yet' : `${Math.round(share * 100)}% of ${total} finished demos were handled by MetaMate alone; ${overview.humanAssisted} needed an expert`}>
          <defs>
            <linearGradient id="gauge-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
          </defs>
          {Array.from({ length: ticks }, (_, i) => {
            const t = i / (ticks - 1)
            const angle = Math.PI * (1 - t)
            const [x1, y1] = point(angle, 150)
            const [x2, y2] = point(angle, 178)
            const active = share !== null && t <= share
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={4} strokeLinecap="round" stroke={active ? '#ea580c' : 'currentColor'} className={active ? undefined : 'text-muted-foreground/25'} />
          })}
          <path d={`M ${cx - 120} ${cy} A 120 120 0 0 1 ${cx + 120} ${cy} Z`} fill={share === null ? 'currentColor' : 'url(#gauge-fill)'} className={share === null ? 'text-muted' : undefined} />
          {share !== null && <circle cx={mx} cy={my} r={7} fill="#fff" stroke="#ea580c" strokeWidth={3} />}
          <text x={cx} y={cy - 38} textAnchor="middle" className="fill-white text-[64px] font-bold" style={share === null ? { fill: 'currentColor' } : undefined}>
            {share === null ? '—' : `${Math.round(share * 100)}%`}
          </text>
          <text x={cx} y={cy - 12} textAnchor="middle" className="text-[13px] font-semibold tracking-[0.2em]" style={{ fill: share === null ? 'currentColor' : '#fff7ed' }}>
            SELF-SERVED
          </text>
        </svg>
      </div>
      <ul className="flex flex-wrap justify-center gap-5 text-xs" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-[#ea580c]" /> MetaMate only · <span className="font-semibold">{overview.metamateOnly}</span>
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-[#2563eb]" /> Human assisted · <span className="font-semibold">{overview.humanAssisted}</span>
        </li>
      </ul>
      <p className="mt-1 text-center text-xs text-muted-foreground">Of {total} finished demo{total === 1 ? '' : 's'}; human assisted = an expert actually joined.</p>
    </Panel>
  )
}

function activityText(item: AnalyticsActivity): { text: string; icon: React.ReactNode; tone: string; label?: string } {
  switch (item.kind) {
    case 'DEMO_COMPLETED':
      return { text: `${item.prospectName} finished a ${item.productName} demo`, icon: <Check className="size-3.5" />, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' }
    case 'DEMO_FAILED':
      return { text: `${item.prospectName}'s ${item.productName} demo stopped with an error`, icon: <CircleX className="size-3.5" />, tone: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' }
    case 'EXPERT_JOINED':
      return {
        text:
          item.category && item.category !== 'HUMAN_REQUESTED'
            ? `${item.expertName ?? 'A teammate'} joined ${item.prospectName}'s demo for ${ESCALATION_CATEGORY_LABELS[item.category].toLowerCase()}`
            : `${item.expertName ?? 'A teammate'} joined ${item.prospectName}'s demo on request`,
        icon: <UserRound className="size-3.5" />,
        tone: 'bg-foreground text-background',
      }
    case 'UNANSWERED':
      return { text: item.question ?? 'A question', label: 'Unanswered', icon: <AlertTriangle className="size-3.5" />, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300' }
  }
}

function ActivityCard({ activity }: { activity: AnalyticsActivity[] }) {
  return (
    <Panel>
      <Eyebrow>Recent activity</Eyebrow>
      {activity.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {activity.map((item, i) => {
            const { text, icon, tone, label } = activityText(item)
            return (
              <li key={`${item.kind}-${item.at}-${i}`}>
                <Link to={`/analytics/sessions/${item.sessionId}`} className="flex gap-2.5 rounded-md hover:bg-muted/60">
                  <span aria-hidden="true" className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md', tone)}>
                    {icon}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-xs">
                      {label && <span className="font-medium text-amber-700 dark:text-amber-400">{label}: </span>}
                      {text}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">{formatShortDateTime(item.at)}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}

function TopicsCard({ overview }: { overview: AnalyticsOverview }) {
  const max = Math.max(1, ...overview.topics.map((t) => t.count))
  return (
    <Panel>
      <PanelTitle>Escalations by topic</PanelTitle>
      {overview.topics.length === 0 ? (
        <Empty>No questions needed a human yet.</Empty>
      ) : (
        <ul className="space-y-2.5">
          {overview.topics.slice(0, 6).map((topic) => (
            <li key={topic.category} className="text-sm" title={`${ESCALATION_CATEGORY_LABELS[topic.category]}: ${topic.count}`}>
              <span className="flex justify-between gap-2">
                <span>{ESCALATION_CATEGORY_LABELS[topic.category]}</span>
                <span className="text-xs font-medium">{topic.count}</span>
              </span>
              <span className="mt-1 block h-1.5 rounded-full bg-muted" aria-hidden="true">
                <span className="block h-full rounded-full bg-orange-600" style={{ width: `${(topic.count / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const ACTION_TONES = {
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  dark: 'bg-foreground text-background',
} as const

function ActionRow({ to, tone, icon, text }: { to: string; tone: keyof typeof ACTION_TONES; icon: React.ReactNode; text: string }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 rounded-lg p-1.5 text-sm font-medium hover:bg-muted/60">
        <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', ACTION_TONES[tone])}>
          {icon}
        </span>
        <span className="flex-1">{text}</span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  )
}
