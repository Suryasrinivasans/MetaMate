import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { DemoSession, Product } from '@metamate/shared'
import { Badge } from '@/components/ui/badge'
import { OperatorKeyHint, operatorErrorMessage } from '@/components/analytics/AnalyticsUi'
import { listDemoSessions } from '@/services/analyticsApi'
import { SESSION_STATUS_LABELS, formatDuration } from '@/lib/format'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { CredentialStatusBadge, LearningStatusBadge } from '@/components/products/ProductStatusBadges'
import { formatDateTime } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { isAbortError } from '@/services/apiClient'
import { listProducts } from '@/services/productApi'

type LoadState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; products: Product[] }

/** Product dashboard: lists the real products from GET /api/products. */
export default function DashboardPage() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)
  const reload = useCallback(() => setReloadToken((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    listProducts(controller.signal)
      .then((products) => setState({ kind: 'ready', products }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return
        setState({ kind: 'error', message: error instanceof Error ? error.message : 'Could not load products.' })
      })
    return () => controller.abort()
  }, [reloadToken])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="text-sm text-muted-foreground">Products MetaMate can demo. Data comes straight from the MetaMate server.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={reload} disabled={state.kind === 'loading'}>
            Refresh
          </Button>
          <Button asChild>
            <Link to="/products/new">Register product</Link>
          </Button>
        </div>
      </div>

      {state.kind === 'loading' && <LoadingSpinner label="Loading products…" />}

      {state.kind === 'error' && <ErrorMessage title="Couldn't load products" message={state.message} onRetry={reload} />}

      {state.kind === 'ready' && state.products.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>No products yet</CardTitle>
            <CardDescription>Register the product you want MetaMate to demo. You can add its test login now or later.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/products/new">Register your first product</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {state.kind === 'ready' && state.products.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2" aria-label="Registered products">
          {state.products.map((product) => (
            <li key={product.id}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>
                    <Link to={`/products/${product.id}`} className="hover:underline">
                      {product.name}
                    </Link>
                  </CardTitle>
                  <CardDescription className="break-all">{product.url}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <LearningStatusBadge status={product.learningStatus} />
                    <CredentialStatusBadge configured={product.hasTestCredentials} />
                  </div>
                  <p className="text-xs text-muted-foreground">Updated {formatDateTime(product.updatedAt)}</p>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/products/${product.id}`} aria-label={`Configure ${product.name}`}>
                      Configure
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <RecentSessions products={state.kind === 'ready' ? state.products : []} reloadToken={reloadToken} />
    </div>
  )
}

type SessionsState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; needsKey: boolean }
  | { kind: 'ready'; sessions: DemoSession[] }

function durationOf(session: DemoSession): string {
  if (!session.startedAt || !session.endedAt) return '—'
  return formatDuration(Math.max(0, (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000))
}

/** Operator view of the latest persisted sessions (GET /api/demo-sessions?limit=10), newest first. */
function RecentSessions({ products, reloadToken }: { products: Product[]; reloadToken: number }) {
  const [state, setState] = useState<SessionsState>({ kind: 'loading' })
  const productName = new Map(products.map((p) => [p.id, p.name]))

  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    listDemoSessions(10, controller.signal)
      .then((sessions) => setState({ kind: 'ready', sessions }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setState({ kind: 'error', ...operatorErrorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadToken])

  return (
    <section aria-labelledby="recent-sessions-heading" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="recent-sessions-heading" className="text-lg font-semibold tracking-tight">
          Recent demo sessions
        </h2>
        <Link to="/analytics/calls" className="text-sm text-muted-foreground hover:text-foreground">
          All calls with prospect names →
        </Link>
      </div>
      {state.kind === 'loading' && <LoadingSpinner label="Loading sessions…" />}
      {state.kind === 'error' && (
        <ErrorMessage title="Couldn't load sessions" message={state.message}>
          {state.needsKey && <OperatorKeyHint />}
        </ErrorMessage>
      )}
      {state.kind === 'ready' && state.sessions.length === 0 && <p className="text-sm text-muted-foreground">No demos yet. Start one from "Start a demo".</p>}
      {state.kind === 'ready' && state.sessions.length > 0 && (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2 font-medium">Duration</th>
                  <th className="px-4 py-2"><span className="sr-only">Analytics</span></th>
                </tr>
              </thead>
              <tbody>
                {state.sessions.map((session) => (
                  <tr key={session.id} className="border-b last:border-0">
                    <td className="px-4 py-2">{productName.get(session.productId) ?? 'Unknown product'}</td>
                    <td className="px-4 py-2">
                      <Badge variant={session.status === 'FAILED' ? 'destructive' : session.status === 'COMPLETED' ? 'secondary' : 'outline'}>
                        {SESSION_STATUS_LABELS[session.status]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">{formatDateTime(session.createdAt)}</td>
                    <td className="px-4 py-2">{durationOf(session)}</td>
                    <td className="px-4 py-2 text-right">
                      {session.status === 'COMPLETED' && session.startedAt && (
                        <Link to={`/analytics/sessions/${session.id}`} className="font-medium text-orange-700 hover:underline dark:text-orange-400">
                          Analytics →
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </section>
  )
}
