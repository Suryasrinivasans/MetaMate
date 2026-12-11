import { useCallback, useEffect, useState } from 'react'
import type { AnalyticsOverview } from '@metamate/shared'
import { operatorErrorMessage } from '@/components/analytics/AnalyticsUi'
import { getAnalyticsOverview } from '@/services/analyticsApi'
import { isAbortError } from '@/services/apiClient'

const REFRESH_MS = 30_000

export type OverviewState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; needsKey: boolean }
  | { kind: 'ready'; overview: AnalyticsOverview; refreshing: boolean }

/** Operator overview, refreshed every 30 s while the page is open (and on demand). */
export function useAnalyticsOverview(): { state: OverviewState; refresh: () => void } {
  const [state, setState] = useState<OverviewState>({ kind: 'loading' })
  const [token, setToken] = useState(0)
  const refresh = useCallback(() => setToken((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setState((current) => (current.kind === 'ready' ? { ...current, refreshing: true } : { kind: 'loading' }))
    getAnalyticsOverview(controller.signal)
      .then((overview) => setState({ kind: 'ready', overview, refreshing: false }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return
        setState({ kind: 'error', ...operatorErrorMessage(error) })
      })
    const timer = setTimeout(refresh, REFRESH_MS)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [token, refresh])

  return { state, refresh }
}
