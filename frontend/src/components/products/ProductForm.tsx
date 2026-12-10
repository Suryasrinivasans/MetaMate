import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { CreateProductRequest, Product, UpdateProductRequest } from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiClientError } from '@/services/apiClient'

/**
 * Shared create/edit form for products. Mirrors the backend rules in docs/API_CONTRACTS.md.
 * The test password lives only in this component's state: it's cleared after every submit
 * attempt, never pre-filled, never persisted, never logged.
 */

type FieldName = 'name' | 'url' | 'description' | 'allowedDomains' | 'demoInstructions' | 'testUsername' | 'testPassword'
type FieldErrors = Partial<Record<FieldName, string>>

interface FormValues {
  name: string
  url: string
  description: string
  allowedDomains: string
  demoInstructions: string
  testUsername: string
  testPassword: string
}

type ProductFormProps =
  | { mode: 'create'; onSubmit: (request: CreateProductRequest) => Promise<void> }
  | { mode: 'edit'; product: Product; onSubmit: (request: UpdateProductRequest) => Promise<void> }

const LIMITS = { name: 200, url: 2048, description: 5000, demoInstructions: 10_000, testUsername: 320, testPassword: 512, domains: 25 }
const HOSTNAME = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$/i
const FIELD_NAMES: FieldName[] = ['name', 'url', 'description', 'allowedDomains', 'demoInstructions', 'testUsername', 'testPassword']

function parseDomains(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((d) => d.trim().toLowerCase()).filter(Boolean))]
}

function validate(values: FormValues, mode: 'create' | 'edit'): FieldErrors {
  const errors: FieldErrors = {}
  const name = values.name.trim()
  if (!name) errors.name = 'Product name is required.'
  else if (name.length > LIMITS.name) errors.name = `Use at most ${LIMITS.name} characters.`

  if (mode === 'create') {
    const url = values.url.trim()
    if (!url) errors.url = 'Product URL is required.'
    else if (url.length > LIMITS.url) errors.url = `Use at most ${LIMITS.url} characters.`
    else {
      try {
        const parsed = new URL(url)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') errors.url = 'The URL must start with http:// or https://.'
        else if (parsed.username || parsed.password) errors.url = 'Remove the username/password from the URL; use the test login fields below.'
      } catch {
        errors.url = 'Enter a full URL, e.g. https://app.example.com.'
      }
    }
  }

  if (values.description.trim().length > LIMITS.description) errors.description = `Use at most ${LIMITS.description} characters.`
  if (values.demoInstructions.trim().length > LIMITS.demoInstructions) {
    errors.demoInstructions = `Use at most ${LIMITS.demoInstructions} characters.`
  }

  const domains = parseDomains(values.allowedDomains)
  const badDomain = domains.find((d) => !HOSTNAME.test(d))
  if (badDomain) errors.allowedDomains = `"${badDomain}" isn't a hostname. Use e.g. auth.example.com (no https:// or path).`
  else if (domains.length > LIMITS.domains) errors.allowedDomains = `Use at most ${LIMITS.domains} domains.`

  const hasUser = values.testUsername.trim().length > 0
  const hasPassword = values.testPassword.length > 0
  if (hasUser && !hasPassword) errors.testPassword = 'Enter the test password too, or clear the username.'
  if (!hasUser && hasPassword) errors.testUsername = 'Enter the test username too, or clear the password.'
  if (values.testUsername.trim().length > LIMITS.testUsername) errors.testUsername = `Use at most ${LIMITS.testUsername} characters.`
  if (values.testPassword.length > LIMITS.testPassword) errors.testPassword = `Use at most ${LIMITS.testPassword} characters.`
  return errors
}

function buildCreateRequest(values: FormValues): CreateProductRequest {
  const request: CreateProductRequest = { name: values.name.trim(), url: values.url.trim() }
  if (values.description.trim()) request.description = values.description.trim()
  const domains = parseDomains(values.allowedDomains)
  if (domains.length > 0) request.allowedDomains = domains
  if (values.demoInstructions.trim()) request.demoInstructions = values.demoInstructions.trim()
  if (values.testUsername.trim() && values.testPassword) {
    request.testUsername = values.testUsername.trim()
    request.testPassword = values.testPassword
  }
  return request
}

/** Only fields that differ from the saved product; an empty object means "no changes". */
function buildUpdateRequest(values: FormValues, product: Product): UpdateProductRequest {
  const request: UpdateProductRequest = {}
  if (values.name.trim() !== product.name) request.name = values.name.trim()
  if (values.description.trim() !== product.description) request.description = values.description.trim()
  const domains = parseDomains(values.allowedDomains)
  if (domains.join('\n') !== product.allowedDomains.join('\n')) request.allowedDomains = domains
  // Empty string clears demo instructions (backend stores null).
  if (values.demoInstructions.trim() !== (product.demoInstructions ?? '')) request.demoInstructions = values.demoInstructions.trim()
  if (values.testUsername.trim() && values.testPassword) {
    request.testUsername = values.testUsername.trim()
    request.testPassword = values.testPassword
  }
  return request
}

/** Maps "field: message; field: message" from a VALIDATION_ERROR onto form fields. */
function splitServerValidation(message: string): { fieldErrors: FieldErrors; rest: string[] } {
  const fieldErrors: FieldErrors = {}
  const rest: string[] = []
  for (const part of message.split('; ')) {
    const match = /^([A-Za-z]+)(?:\.\d+)?: (.+)$/.exec(part)
    const field = match?.[1] as FieldName | undefined
    if (match && field && FIELD_NAMES.includes(field)) fieldErrors[field] = match[2]
    else rest.push(part)
  }
  return { fieldErrors, rest }
}

export default function ProductForm(props: ProductFormProps) {
  const { mode } = props
  const product = props.mode === 'edit' ? props.product : null
  const idPrefix = useId()

  const [values, setValues] = useState<FormValues>(() => ({
    name: product?.name ?? '',
    url: product?.url ?? '',
    description: product?.description ?? '',
    allowedDomains: product?.allowedDomains.join('\n') ?? '',
    demoInstructions: product?.demoInstructions ?? '',
    testUsername: '',
    testPassword: '',
  }))
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<ApiClientError | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // A half-filled credential pair counts as a change so the user can submit and see why it's incomplete.
  const credentialTouched = values.testUsername.trim().length > 0 || values.testPassword.length > 0
  const hasChanges = product ? credentialTouched || Object.keys(buildUpdateRequest(values, product)).length > 0 : true

  function update(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
  }

  function clearCredentials() {
    setValues((current) => ({ ...current, testUsername: '', testPassword: '' }))
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)

    const errors = validate(values, mode)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      if (props.mode === 'create') await props.onSubmit(buildCreateRequest(values))
      else await props.onSubmit(buildUpdateRequest(values, props.product))
    } catch (error) {
      const apiError =
        error instanceof ApiClientError ? error : new ApiClientError('INTERNAL_ERROR', 'Something went wrong. Please try again.')
      if (apiError.code === 'VALIDATION_ERROR') {
        const { fieldErrors: serverFieldErrors, rest } = splitServerValidation(apiError.message)
        setFieldErrors(serverFieldErrors)
        if (rest.length > 0) setFormError(new ApiClientError(apiError.code, rest.join(' '), apiError.status))
      } else {
        setFormError(apiError)
      }
    } finally {
      // Never keep a password around after a submit attempt, successful or not.
      setValues((current) => ({ ...current, testPassword: '' }))
      setSubmitting(false)
    }
  }

  const field = (name: FieldName, hasHint = true) => ({
    id: `${idPrefix}-${name}`,
    name,
    'aria-invalid': fieldErrors[name] ? true : undefined,
    'aria-describedby': [fieldErrors[name] && `${idPrefix}-${name}-error`, hasHint && `${idPrefix}-${name}-hint`].filter(Boolean).join(' ') || undefined,
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formError && <FormErrorAlert error={formError} onClearCredentials={clearCredentials} />}

      <fieldset disabled={submitting} className="space-y-5">
        <Field label="Product name" required hint="Shown to your team and in demos." error={fieldErrors.name} id={field('name').id}>
          <Input {...field('name')} aria-required="true" value={values.name} maxLength={LIMITS.name} onChange={(e) => update('name', e.target.value)} />
        </Field>

        {mode === 'create' ? (
          <Field
            label="Product URL"
            required
            hint="The page MetaMate opens to demo the product. A URL that's already registered reuses the existing product."
            error={fieldErrors.url}
            id={field('url').id}
          >
            <Input {...field('url')} aria-required="true" type="url" inputMode="url" placeholder="https://app.example.com" value={values.url} onChange={(e) => update('url', e.target.value)} />
          </Field>
        ) : (
          <Field label="Product URL" hint="The URL can't be changed. A different URL is a different product." id={field('url').id}>
            <Input {...field('url')} value={values.url} readOnly className="bg-muted" />
          </Field>
        )}

        <Field label="Description" hint="Optional. What the product does." error={fieldErrors.description} id={field('description').id}>
          <Textarea {...field('description')} rows={3} value={values.description} onChange={(e) => update('description', e.target.value)} />
        </Field>

        <Field
          label="Additional allowed domains"
          hint="Optional. Other hostnames the demo browser may visit, e.g. a login domain. One per line. The product URL's own domain is always allowed."
          error={fieldErrors.allowedDomains}
          id={field('allowedDomains').id}
        >
          <Textarea {...field('allowedDomains')} rows={2} placeholder="auth.example.com" value={values.allowedDomains} onChange={(e) => update('allowedDomains', e.target.value)} />
        </Field>

        <Field
          label="Demo instructions"
          hint={mode === 'edit' ? 'Optional. Clear the text to remove them.' : 'Optional. Guidance for the demo, e.g. which workflow to show first.'}
          error={fieldErrors.demoInstructions}
          id={field('demoInstructions').id}
        >
          <Textarea {...field('demoInstructions')} rows={3} value={values.demoInstructions} onChange={(e) => update('demoInstructions', e.target.value)} />
        </Field>

        <div className="space-y-4 rounded-lg border p-4">
          <div>
            <h3 className="text-sm font-medium">{product?.hasTestCredentials ? 'Replace test login' : 'Test login (optional)'}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Use a dedicated <strong>test account</strong> only, never a real customer or employee login. The password is
              encrypted on the server and is never shown again.
              {product?.hasTestCredentials && ' A test login is already saved; fill in both fields only to replace it.'}
            </p>
          </div>
          <Field label="Test username" error={fieldErrors.testUsername} id={field('testUsername').id}>
            <Input {...field('testUsername', false)} autoComplete="off" value={values.testUsername} onChange={(e) => update('testUsername', e.target.value)} />
          </Field>
          <Field label="Test password" error={fieldErrors.testPassword} id={field('testPassword').id}>
            <Input {...field('testPassword', false)} type="password" autoComplete="new-password" value={values.testPassword} onChange={(e) => update('testPassword', e.target.value)} />
          </Field>
        </div>
      </fieldset>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={submitting || !hasChanges}>
          {submitting ? 'Saving…' : mode === 'create' ? 'Register product' : 'Save changes'}
        </Button>
        {mode === 'edit' && !hasChanges && !submitting && <span className="text-sm text-muted-foreground">No changes to save.</span>}
      </div>
    </form>
  )
}

function Field({ id, label, hint, error, required, children }: { id: string; label: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span aria-hidden="true" className="text-destructive">*</span>}
        {required && <span className="sr-only">(required)</span>}
      </Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function FormErrorAlert({ error, onClearCredentials }: { error: ApiClientError; onClearCredentials: () => void }) {
  if (error.code === 'CREDENTIAL_ENCRYPTION_UNAVAILABLE') {
    return (
      <ErrorMessage title="Test login can't be saved yet" message="Test credential storage isn't configured on the MetaMate server, so nothing was saved.">
        <p className="mt-1">You can save the product without a test login now and add one later, once credential storage is set up.</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onClearCredentials}>
          Remove test login from this form
        </Button>
      </ErrorMessage>
    )
  }
  const title = error.code === 'VALIDATION_ERROR' ? 'Please check the form' : error.code === 'NOT_FOUND' ? 'Product not found' : "Couldn't save"
  return <ErrorMessage title={title} message={error.message} />
}
