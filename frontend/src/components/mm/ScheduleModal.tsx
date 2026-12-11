import { useEffect, useId, useState, type FormEvent } from 'react'
import { CalendarPlus, Check, Copy } from 'lucide-react'
import type { ClientSummary, InviteDeliveryStatus, Product, ScheduleDemoResponse, TeamMember } from '@metamate/shared'
import { roleName } from '@/components/meeting/EscalationOverlay'
import { listClients, listTeam } from '@/services/directoryApi'
import { listProducts } from '@/services/productApi'
import { scheduleDemo } from '@/services/demoSessionApi'
import { availabilityLabel, Field, Modal, Spinner } from './ui'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NEW_CLIENT = '__new__'

const INVITE_TEXT: Record<InviteDeliveryStatus, string> = {
  SENT: 'Calendar invite sent',
  NOT_CONFIGURED: 'Not sent: calendar isn’t connected on the server',
  FAILED: 'Not sent: the calendar provider returned an error',
  SKIPPED_TEST_ADDRESS: 'Not sent: example/test address',
  NOT_REQUESTED: 'Not sent (you chose not to send invites)',
}

function defaultDate(): { date: string; time: string } {
  const d = new Date(Date.now() + 24 * 3600_000)
  d.setMinutes(0, 0, 0)
  d.setHours(10)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: '10:00' }
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="mm-link">
        <input id={id} className="inp" readOnly value={value} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="ghost"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(value)
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

/** Admin: book a demo. Success is shown only from the server's answer, including each invite's real status. */
export default function ScheduleModal({
  open,
  onOpenChange,
  productId,
  onScheduled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  productId?: string
  onScheduled?: (result: ScheduleDemoResponse) => void
}) {
  const ids = useId()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [clients, setClients] = useState<ClientSummary[] | null>(null)
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState(() => ({
    productId: productId ?? '',
    client: NEW_CLIENT,
    name: '',
    email: '',
    company: '',
    ...defaultDate(),
    duration: '30',
    support: 'auto',
    sendInvites: true,
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ScheduleDemoResponse | null>(null)

  useEffect(() => {
    if (!open) return
    setResult(null)
    setSubmitError(null)
    const controller = new AbortController()
    Promise.all([listProducts(controller.signal), listClients(controller.signal), listTeam(controller.signal)])
      .then(([p, c, t]) => {
        setProducts(p)
        setClients(c)
        setTeam(t)
        setForm((f) => ({ ...f, productId: f.productId || productId || (p.length === 1 ? p[0]!.id : ''), client: c.length > 0 && f.client === NEW_CLIENT && !f.name ? c[0]!.email : f.client }))
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Could not load the form.'))
    return () => controller.abort()
  }, [open, productId])

  const set = (key: keyof typeof form, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const found: Record<string, string> = {}
    if (!form.productId) found.productId = 'Choose a product.'
    const existing = clients?.find((c) => c.email === form.client)
    const prospect = existing
      ? { name: existing.name, email: existing.email, ...(existing.company ? { company: existing.company } : {}) }
      : { name: form.name.trim(), email: form.email.trim(), ...(form.company.trim() ? { company: form.company.trim() } : {}) }
    if (!existing) {
      if (!prospect.name) found.name = 'Enter the client’s name.'
      if (!EMAIL.test(prospect.email)) found.email = 'Enter a valid email.'
    }
    const when = new Date(`${form.date}T${form.time}`)
    if (Number.isNaN(when.getTime())) found.date = 'Pick a date and time.'
    else if (when.getTime() < Date.now() + 60_000) found.date = 'Pick a time in the future.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setSubmitError(null)
    try {
      const response = await scheduleDemo({
        productId: form.productId,
        prospect,
        scheduledFor: when.toISOString(),
        durationMinutes: Number(form.duration),
        supportTeamMemberId: form.support === 'none' ? null : form.support,
        sendInvites: form.sendInvites,
      })
      setResult(response)
      onScheduled?.(response)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not schedule the demo.')
    } finally {
      setBusy(false)
    }
  }

  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setResult(null)
      setForm((f) => ({ ...f, name: '', email: '', company: '' }))
    }
  }

  return (
    <Modal open={open} onOpenChange={close} title={result ? 'Demo scheduled' : 'Schedule a demo'} icon={<CalendarPlus size={20} aria-hidden="true" />} wide>
      {loadError && <p className="mm-field-error">{loadError}</p>}
      {!loadError && (!products || !clients || !team) && <Spinner label="Loading…" />}
      {result && (
        <div className="mm-form">
          <p className="cap">
            {result.prospect.name} · {new Date(result.session.scheduledFor ?? '').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            {result.standby ? ` · standby: ${result.standby.name}` : ' · no standby teammate'}
          </p>
          <CopyField label="Prospect’s join link (personal; share only with them)" value={result.prospectJoinUrl} />
          <CopyField label="Standby teammate link (their dashboard)" value={`${window.location.origin}/support`} />
          <dl className="mm-kv">
            <dt>Prospect invite</dt>
            <dd>{INVITE_TEXT[result.invites.prospect]}</dd>
            <dt>Teammate invite</dt>
            <dd>{result.standby ? INVITE_TEXT[result.invites.support] : 'No standby teammate'}</dd>
          </dl>
          <p className="fine mut">This link is shown once. If it’s lost, schedule a new demo.</p>
          <div className="mm-actions">
            <button type="button" className="btn" onClick={() => close(false)}>
              Done
            </button>
          </div>
        </div>
      )}
      {!result && products && clients && team && (
        <form className="mm-form" onSubmit={submit} noValidate>
          <Field label="Product" htmlFor={`${ids}-p`} error={errors.productId}>
            <select id={`${ids}-p`} className="inp" value={form.productId} onChange={(e) => set('productId', e.target.value)} disabled={!!productId}>
              <option value="">Choose a product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Client" htmlFor={`${ids}-c`}>
            <select id={`${ids}-c`} className="inp" value={form.client} onChange={(e) => set('client', e.target.value)}>
              {clients.map((c) => (
                <option key={c.email} value={c.email}>
                  {c.name}
                  {c.company ? ` · ${c.company}` : ''} ({c.email})
                </option>
              ))}
              <option value={NEW_CLIENT}>+ New client…</option>
            </select>
          </Field>
          {form.client === NEW_CLIENT && (
            <div className="mm-row2">
              <Field label="Name" htmlFor={`${ids}-n`} error={errors.name}>
                <input id={`${ids}-n`} className="inp" value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} />
              </Field>
              <Field label="Email" htmlFor={`${ids}-e`} error={errors.email}>
                <input id={`${ids}-e`} className="inp" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} maxLength={320} />
              </Field>
              <Field label="Company (optional)" htmlFor={`${ids}-co`}>
                <input id={`${ids}-co`} className="inp" value={form.company} onChange={(e) => set('company', e.target.value)} maxLength={200} />
              </Field>
            </div>
          )}
          <div className="mm-row2">
            <Field label="Date" htmlFor={`${ids}-d`} error={errors.date}>
              <input id={`${ids}-d`} className="inp" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label="Time" htmlFor={`${ids}-t`}>
              <input id={`${ids}-t`} className="inp" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} />
            </Field>
            <Field label="Length" htmlFor={`${ids}-l`}>
              <select id={`${ids}-l`} className="inp" value={form.duration} onChange={(e) => set('duration', e.target.value)}>
                <option value="15">15 min</option>
                <option value="30">30 min</option>
                <option value="45">45 min</option>
                <option value="60">60 min</option>
              </select>
            </Field>
          </div>
          <Field label="Standby teammate" htmlFor={`${ids}-s`} hint="Joins only if the prospect asks for a person.">
            <select id={`${ids}-s`} className="inp" value={form.support} onChange={(e) => set('support', e.target.value)}>
              <option value="auto">Auto: first available teammate</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {roleName(m.role)} · {availabilityLabel(m.availabilityStatus)}
                </option>
              ))}
              <option value="none">No standby</option>
            </select>
          </Field>
          <label className="row" style={{ gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={form.sendInvites} onChange={(e) => set('sendInvites', e.target.checked)} /> Send calendar invites (if the calendar is connected)
          </label>
          {submitError && (
            <p className="mm-field-error" role="alert">
              {submitError}
            </p>
          )}
          <div className="mm-actions">
            <button type="button" className="ghost" onClick={() => close(false)}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Scheduling…' : 'Schedule demo'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
