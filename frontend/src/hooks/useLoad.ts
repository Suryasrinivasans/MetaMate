import { useCallback, useEffect, useState } from 'react'
import { isAbortError } from '@/services/apiClient'

export type LoadState<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

/** Loads data on mount and on reload(); aborts on unmount. `pollMs` refreshes quietly in the background. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[], pollMs?: number) {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' })
  const [token, setToken] = useState(0)
  const reload = useCallback(() => setToken((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setState((s) => (s.status === 'ready' ? s : { status: 'error', message: error instanceof Error ? error.message : 'Could not load.' }))
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, token])

  useEffect(() => {
    if (!pollMs) return
    const t = window.setInterval(reload, pollMs)
    return () => window.clearInterval(t)
  }, [pollMs, reload])

  const set = useCallback((data: T) => setState({ status: 'ready', data }), [])
  return { state, reload, set }
}
