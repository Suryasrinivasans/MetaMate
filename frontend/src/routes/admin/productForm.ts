import type { CreateProductRequest, Product, UpdateProductRequest } from '@metamate/shared'

/** Product form validation and request building (moved from the old ProductForm; behaviour unchanged). */
export type FieldName = 'name' | 'url' | 'description' | 'allowedDomains' | 'demoInstructions' | 'testUsername' | 'testPassword'
export type FieldErrors = Partial<Record<FieldName, string>>

export interface FormValues {
  name: string
  url: string
  description: string
  allowedDomains: string
  demoInstructions: string
  testUsername: string
  testPassword: string
}


const LIMITS = { name: 200, url: 2048, description: 5000, demoInstructions: 10_000, testUsername: 320, testPassword: 512, domains: 25 }
const HOSTNAME = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$/i
const FIELD_NAMES: FieldName[] = ['name', 'url', 'description', 'allowedDomains', 'demoInstructions', 'testUsername', 'testPassword']

export function parseDomains(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((d) => d.trim().toLowerCase()).filter(Boolean))]
}

export function validate(values: FormValues, mode: 'create' | 'edit'): FieldErrors {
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

export function buildCreateRequest(values: FormValues): CreateProductRequest {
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
export function buildUpdateRequest(values: FormValues, product: Product): UpdateProductRequest {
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
export function splitServerValidation(message: string): { fieldErrors: FieldErrors; rest: string[] } {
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

