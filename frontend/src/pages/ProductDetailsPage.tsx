import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { CheckCircle2, Info } from 'lucide-react'
import type { Product, ProductLearningStatus, UpdateProductRequest } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import { Button } from '@/components/ui/button'
import LoadingSpinner from '@/components/LoadingSpinner'
import ProductForm from '@/components/products/ProductForm'
import ProductLearningPanel from '@/components/products/ProductLearningPanel'
import { CredentialStatusBadge, LearningStatusBadge } from '@/components/products/ProductStatusBadges'
import { formatDateTime } from '@/lib/format'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { getProduct, updateProduct } from '@/services/productApi'
import type { ProductNotice } from './ProductSetupPage'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'invalid-id' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; product: Product }

/** Product details + configuration (GET/PATCH /api/products/:id). Shows public fields only. */
export default function ProductDetailsPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)
  const [saved, setSaved] = useState(false)
  // One-time notice from the registration page; cleared from history so a refresh doesn't repeat it.
  const [notice] = useState<ProductNotice | null>(() => (location.state as ProductNotice | null) ?? null)
  const reload = useCallback(() => setReloadToken((n) => n + 1), [])

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    getProduct(id, controller.signal)
      .then((product) => setState({ kind: 'ready', product }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return
        if (error instanceof ApiClientError && error.code === 'NOT_FOUND') setState({ kind: 'not-found' })
        else if (error instanceof ApiClientError && error.code === 'VALIDATION_ERROR') setState({ kind: 'invalid-id' })
        else setState({ kind: 'error', message: error instanceof Error ? error.message : 'Could not load the product.' })
      })
    return () => controller.abort()
  }, [id, reloadToken])

  const handleLearningStatus = useCallback((learningStatus: ProductLearningStatus, lastLearnedAt: string | null) => {
    setState((current) =>
      current.kind === 'ready' && (current.product.learningStatus !== learningStatus || current.product.lastLearnedAt !== lastLearnedAt)
        ? { kind: 'ready', product: { ...current.product, learningStatus, lastLearnedAt } }
        : current,
    )
  }, [])

  async function handleUpdate(request: UpdateProductRequest) {
    setSaved(false)
    const product = await updateProduct(id, request)
    setState({ kind: 'ready', product })
    setSaved(true)
  }

  const backLink = (
    <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
      ← Products
    </Link>
  )

  if (state.kind === 'loading') return <div>{backLink}<LoadingSpinner label="Loading product…" /></div>
  if (state.kind === 'not-found' || state.kind === 'invalid-id') {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorMessage
          title={state.kind === 'not-found' ? 'Product not found' : 'Invalid product link'}
          message={state.kind === 'not-found' ? 'No product exists with this ID. It may have been removed.' : "This link doesn't contain a valid product ID."}
        />
      </div>
    )
  }
  if (state.kind === 'error') {
    return <div className="space-y-4">{backLink}<ErrorMessage title="Couldn't load the product" message={state.message} onRetry={reload} /></div>
  }

  const { product } = state
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        {backLink}
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
            <p className="break-all text-sm text-muted-foreground">{product.url}</p>
          </div>
          <Button asChild>
            <Link to={`/demo?productId=${encodeURIComponent(product.id)}`}>Start a demo</Link>
          </Button>
        </div>
      </div>

      {notice?.notice === 'created' && (
        <Alert role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertTitle>Product registered</AlertTitle>
          <AlertDescription>It hasn't been learned yet: use "Learn product" below so MetaMate knows it before a demo.</AlertDescription>
        </Alert>
      )}
      {notice?.notice === 'reused' && (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertTitle>This product was already registered</AlertTitle>
          <AlertDescription>
            A product with the same URL already exists, so MetaMate is reusing it. Its existing configuration and knowledge were
            kept and nothing you entered was saved.
            {notice.credentialsIgnored && ' The test login you entered was not saved either; replace it below if needed.'}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Status</CardTitle>
          <CardDescription>Real status from the MetaMate server.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <LearningStatusBadge status={product.learningStatus} />
            <CredentialStatusBadge configured={product.hasTestCredentials} />
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-muted-foreground">
            <dt>Last learned</dt>
            <dd>{product.lastLearnedAt ? formatDateTime(product.lastLearnedAt) : 'Never'}</dd>
            <dt>Registered</dt>
            <dd>{formatDateTime(product.createdAt)}</dd>
            <dt>Last updated</dt>
            <dd>{formatDateTime(product.updatedAt)}</dd>
          </dl>
        </CardContent>
      </Card>

      <ProductLearningPanel productId={product.id} hasTestCredentials={product.hasTestCredentials} onStatusChange={handleLearningStatus} />

      <Card>
        <CardHeader>
          <CardTitle>Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {saved && (
            <Alert role="status">
              <CheckCircle2 aria-hidden="true" />
              <AlertTitle>Changes saved</AlertTitle>
            </Alert>
          )}
          {/* Re-mount with fresh values after each save; also guarantees password fields start empty. */}
          <ProductForm key={product.updatedAt} mode="edit" product={product} onSubmit={handleUpdate} />
        </CardContent>
      </Card>
    </div>
  )
}
