import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { CreateDemoSessionRequest, Product } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveJoinKey } from '@/lib/joinKeyStore'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { createDemoSession } from '@/services/demoSessionApi'
import { listProducts } from '@/services/productApi'

/** State handed to the demo room: the click here counts as the user gesture for auto-joining. */
export interface DemoRoomEntryState {
  autoJoin: true
  productName: string
}

type Field = 'productId' | 'name' | 'email' | 'company' | 'jobTitle'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(values: Record<Field, string>): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {}
  if (!values.productId) errors.productId = 'Choose a product.'
  if (!values.name.trim()) errors.name = 'Enter your name.'
  else if (values.name.trim().length > 200) errors.name = 'Use 200 characters or fewer.'
  if (!EMAIL.test(values.email.trim()) || values.email.trim().length > 320) errors.email = 'Enter a valid email address.'
  if (values.company.trim().length > 200) errors.company = 'Use 200 characters or fewer.'
  if (values.jobTitle.trim().length > 200) errors.jobTitle = 'Use 200 characters or fewer.'
  return errors
}

/** Instant demo request: creates a real demo session + LiveKit room, then opens the meeting. */
export default function DemoRequestPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const idPrefix = useId()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [values, setValues] = useState<Record<Field, string>>({
    productId: searchParams.get('productId') ?? '',
    name: '',
    email: '',
    company: '',
    jobTitle: '',
  })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [submitError, setSubmitError] = useState<ApiClientError | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoadError(null)
    listProducts(controller.signal)
      .then((list) => {
        setProducts(list)
        // Preselect when there's only one product, or keep a valid ?productId=.
        setValues((current) => ({
          ...current,
          productId: list.some((p) => p.id === current.productId) ? current.productId : list.length === 1 ? list[0]!.id : '',
        }))
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(error instanceof Error ? error.message : 'Could not load products.')
      })
    return () => controller.abort()
  }, [reload])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return // one session per click, even on double-submit
    const found = validate(values)
    setErrors(found)
    setSubmitError(null)
    if (Object.keys(found).length > 0) return

    const request: CreateDemoSessionRequest = {
      productId: values.productId,
      prospect: {
        name: values.name.trim(),
        email: values.email.trim(),
        ...(values.company.trim() ? { company: values.company.trim() } : {}),
        ...(values.jobTitle.trim() ? { jobTitle: values.jobTitle.trim() } : {}),
      },
    }
    inFlight.current = true
    setSubmitting(true)
    try {
      const { session, joinKey } = await createDemoSession(request)
      saveJoinKey(session.id, joinKey)
      const productName = products?.find((p) => p.id === session.productId)?.name ?? 'Product demo'
      const state: DemoRoomEntryState = { autoJoin: true, productName }
      navigate(`/demo/${session.id}`, { state })
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error : new ApiClientError('INTERNAL_ERROR', 'Something went wrong. Please try again.'))
      inFlight.current = false
      setSubmitting(false)
    }
  }

  const fieldProps = (name: Field) => ({
    id: `${idPrefix}-${name}`,
    name,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${idPrefix}-${name}-error` : undefined,
  })
  const update = (name: Field, value: string) => setValues((current) => ({ ...current, [name]: value }))
  const fieldError = (name: Field) =>
    errors[name] && (
      <p id={`${idPrefix}-${name}-error`} className="text-sm text-destructive">
        {errors[name]}
      </p>
    )

  if (loadError) return <ErrorMessage title="Couldn't load products" message={loadError} onRetry={() => setReload((n) => n + 1)} />
  if (!products) return <LoadingSpinner label="Loading products…" />

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Start a live demo</h1>
        <p className="text-sm text-muted-foreground">
          You'll join a live video call. MetaMate's AI agent walks you through the product, and a teammate can join if needed.
        </p>
      </div>

      {products.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No products to demo yet</CardTitle>
            <CardDescription>Register a product first.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/products/new">Register a product</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {submitError && (
                <ErrorMessage
                  title={submitError.code === 'LIVEKIT_UNAVAILABLE' || submitError.code === 'LIVEKIT_ERROR' ? "The meeting couldn't be set up" : "Couldn't start the demo"}
                  message={submitError.message}
                />
              )}
              <fieldset disabled={submitting} className="space-y-5">
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-productId`}>Product</Label>
                  <select
                    {...fieldProps('productId')}
                    value={values.productId}
                    onChange={(e) => update('productId', e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
                  >
                    <option value="">Choose a product…</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                      </option>
                    ))}
                  </select>
                  {fieldError('productId')}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-name`}>Your name</Label>
                  <Input {...fieldProps('name')} autoComplete="name" value={values.name} onChange={(e) => update('name', e.target.value)} />
                  {fieldError('name')}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-email`}>Work email</Label>
                  <Input {...fieldProps('email')} type="email" autoComplete="email" value={values.email} onChange={(e) => update('email', e.target.value)} />
                  {fieldError('email')}
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-company`}>Company (optional)</Label>
                    <Input {...fieldProps('company')} autoComplete="organization" value={values.company} onChange={(e) => update('company', e.target.value)} />
                    {fieldError('company')}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${idPrefix}-jobTitle`}>Job title (optional)</Label>
                    <Input {...fieldProps('jobTitle')} autoComplete="organization-title" value={values.jobTitle} onChange={(e) => update('jobTitle', e.target.value)} />
                    {fieldError('jobTitle')}
                  </div>
                </div>
              </fieldset>
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Setting up your meeting…' : 'Start demo'}
                </Button>
                <span className="text-xs text-muted-foreground">Your browser will ask for camera and microphone access.</span>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
