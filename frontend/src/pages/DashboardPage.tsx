import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Product } from '@metamate/shared'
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
    </div>
  )
}
