import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, BookOpenCheck, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import type { ProductKnowledge, ProductLearningStatus, ProductLearningStatusResponse } from '@metamate/shared'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { getLearningStatus, listKnowledge, startLearning } from '@/services/productApi'

/** Polling while a run is in progress. Learning visits at most 5 pages; give up waiting after 10 min. */
const POLL_MS = 3_000
const MAX_WAIT_MS = 10 * 60_000

interface ProductLearningPanelProps {
  productId: string
  hasTestCredentials: boolean
  /** Lets the page refresh its own status badge when the learning status changes. */
  onStatusChange: (status: ProductLearningStatus, lastLearnedAt: string | null) => void
}

type View = 'not-learned' | 'learning' | 'learned' | 'partial' | 'failed'

/** Display state derived only from real backend fields (learningStatus + partial). */
function viewOf(status: ProductLearningStatusResponse): View {
  switch (status.learningStatus) {
    case 'NOT_STARTED':
      return 'not-learned'
    case 'LEARNING':
      return 'learning'
    case 'FAILED':
      return 'failed'
    case 'COMPLETED':
      return status.partial ? 'partial' : 'learned'
  }
}

const TITLES: Record<View, string> = {
  'not-learned': 'Not learned yet',
  learning: 'Learning in progress…',
  learned: 'Learned',
  partial: 'Partially learned',
  failed: 'Learning failed',
}

/**
 * Product learning (Dev B's engine): POST /learn starts a background run (202) or reuses existing
 * knowledge (200 reused); this panel then polls /knowledge/status until the run ends. No progress
 * percentage is shown because the backend does not report one.
 */
export default function ProductLearningPanel({ productId, hasTestCredentials, onStatusChange }: ProductLearningPanelProps) {
  const [status, setStatus] = useState<ProductLearningStatusResponse | null>(null)
  const [knowledge, setKnowledge] = useState<ProductKnowledge[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [pollSince, setPollSince] = useState<number | null>(null)
  const [timedOut, setTimedOut] = useState(false)

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const next = await getLearningStatus(productId, signal)
      setStatus(next)
      setLoadError(null)
      onStatusChange(next.learningStatus, next.lastLearnedAt)
      if (next.learningStatus === 'COMPLETED') setKnowledge(await listKnowledge(productId, signal).catch(() => null))
      return next
    },
    [productId, onStatusChange],
  )

  // Initial load; resumes polling if a run is already in progress (e.g. the user came back to the page).
  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
      .then((next) => {
        if (next.learningStatus === 'LEARNING') setPollSince(Date.now())
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(error instanceof Error ? error.message : 'Could not load the learning status.')
      })
    return () => controller.abort()
  }, [refresh])

  // Poll while learning; stop on a terminal status, on timeout or on unmount.
  useEffect(() => {
    if (pollSince === null) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      if (Date.now() - pollSince > MAX_WAIT_MS) {
        setTimedOut(true)
        setPollSince(null)
        return
      }
      refresh(controller.signal)
        .then((next) => {
          if (next.learningStatus !== 'LEARNING') setPollSince(null)
        })
        .catch(() => undefined) // a missed poll is retried on the next tick
    }, POLL_MS)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [pollSince, refresh])

  async function learn(force: boolean) {
    if (starting || pollSince !== null) return
    setStarting(true)
    setActionError(null)
    setNotice(null)
    setTimedOut(false)
    try {
      const result = await startLearning(productId, force)
      if ('started' in result) {
        setStatus((current) => (current ? { ...current, learningStatus: 'LEARNING' } : current))
        onStatusChange('LEARNING', status?.lastLearnedAt ?? null)
        setPollSince(Date.now())
      } else {
        setNotice(`Already learned (${result.items} knowledge items), so nothing was re-run. Use "Learn again" to refresh it.`)
        await refresh()
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'LEARNING_IN_PROGRESS') {
        setNotice('Learning is already running for this product; showing its progress.')
        setPollSince(Date.now())
      } else {
        setActionError(error instanceof Error ? error.message : 'Could not start learning.')
      }
    } finally {
      setStarting(false)
    }
  }

  const view = status ? viewOf(status) : null
  const busy = starting || pollSince !== null || view === 'learning'
  const learned = (knowledge ?? []).filter((k) => k.source === 'LEARNED')
  const pages = learned.filter((k) => k.kind === 'PAGE').map((k) => k.title)
  const overview = learned.find((k) => k.kind === 'NOTE' && k.title === 'Suggested demo flow')
  const summary = overview?.content.split('\n')[0]?.trim() || null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" aria-hidden="true" /> Product learning
        </CardTitle>
        <CardDescription>
          MetaMate opens the product in a cloud browser{hasTestCredentials ? ', signs in with the test login' : ''} and studies up to 5 pages.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {loadError && <p className="text-destructive" role="alert">{loadError}</p>}
        {status && view && (
          <div className="space-y-3" aria-live="polite">
            <p className="flex items-center gap-2 font-medium">
              {view === 'learning' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {(view === 'learned' || view === 'partial') && <BookOpenCheck className="size-4 text-emerald-600" aria-hidden="true" />}
              {view === 'failed' && <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />}
              {TITLES[view]}
            </p>
            {view === 'learning' && <p className="text-muted-foreground">This usually takes one to three minutes. You can leave this page; learning continues.</p>}
            {view === 'failed' && (
              <p className="text-muted-foreground">
                The last run could not learn anything (for example the site didn't load or the AI was unavailable). Any knowledge stored before was kept.
              </p>
            )}
            {view === 'partial' && <p className="text-muted-foreground">Some pages couldn't be analysed and were skipped; the rest was kept.</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-muted-foreground">
              <dt>Last learned</dt>
              <dd>{status.lastLearnedAt ? formatDateTime(status.lastLearnedAt) : 'Never'}</dd>
              <dt>Knowledge items</dt>
              <dd>{status.knowledgeCount}</dd>
              {status.coverage && (
                <>
                  <dt>Pages analysed</dt>
                  <dd>{status.coverage.pagesAnalysed}</dd>
                  <dt>Pages skipped</dt>
                  <dd>{status.coverage.pagesSkipped}</dd>
                </>
              )}
            </dl>
            {summary && (
              <div>
                <p className="font-medium">Summary</p>
                <p className="text-muted-foreground">{summary}</p>
              </div>
            )}
            {pages.length > 0 && (
              <div>
                <p className="font-medium">Pages learned</p>
                <ul className="list-inside list-disc text-muted-foreground">
                  {pages.map((title, i) => (
                    <li key={`${title}-${i}`}>{title}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {timedOut && <p className="text-muted-foreground">Still learning after 10 minutes; stopped checking. Refresh the page to check again.</p>}
        {notice && <p className="text-muted-foreground" role="status">{notice}</p>}
        {actionError && <p className="text-destructive" role="alert">{actionError}</p>}
        <div className="flex flex-wrap gap-2">
          {view !== 'learned' && view !== 'partial' ? (
            <Button onClick={() => void learn(view === 'failed')} disabled={busy || !status}>
              {busy ? 'Learning…' : view === 'failed' ? 'Try again' : 'Learn product'}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void learn(true)} disabled={busy}>
              <RefreshCw className="size-4" aria-hidden="true" /> Learn again
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
