import { useState } from 'react'
import type { ClientSummary, InviteDeliveryStatus, Product, ScheduleDemoResponse } from '@metamate/shared'
import { ScheduleModal, type ScheduleValues } from '@/admin/calendar/ScheduleModal'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { scheduleDemo } from '@/services/demoSessionApi'
import { errorText } from '@/routes/adapters'

const INVITE_TEXT: Record<InviteDeliveryStatus, string> = {
  SENT: 'Calendar invite sent',
  NOT_CONFIGURED: 'Calendar invites are not configured on this server: share the link yourself',
  FAILED: 'The calendar invite could not be sent: share the link yourself',
  SKIPPED_TEST_ADDRESS: 'Test address: no invite sent',
  NOT_REQUESTED: 'No invite requested',
}

const today = () => new Date().toISOString().slice(0, 10)

/**
 * The delivered ScheduleModal wired to POST /api/demo-sessions/schedule. Success is shown only after the
 * API succeeds, with the real invite status and the prospect's personal join link (from the response).
 */
export function useScheduler(products: Product[], clients: ClientSummary[], onBooked: () => void) {
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<ScheduleValues>({ productId: '', clientId: '', date: today(), time: '10:00', durationMin: '30' })
  const [errors, setErrors] = useState<Partial<Record<keyof ScheduleValues, string>>>({})
  const [conflict, setConflict] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [booked, setBooked] = useState<ScheduleDemoResponse | null>(null)
  const [copied, setCopied] = useState(false)

  function openWith(productId?: string) {
    setValues((v) => ({ ...v, productId: productId ?? v.productId ?? products[0]?.id ?? '', clientId: v.clientId || clients[0]?.email || '' }))
    setErrors({})
    setConflict(null)
    setOpen(true)
  }

  async function submit() {
    const e: Partial<Record<keyof ScheduleValues, string>> = {}
    if (!values.productId) e.productId = 'Pick a product.'
    if (!values.clientId) e.clientId = 'Pick a client (add one under People first).'
    const when = new Date(`${values.date}T${values.time}`)
    if (!values.date || Number.isNaN(when.getTime())) e.date = 'Pick a date.'
    else if (when.getTime() < Date.now()) e.time = 'Pick a time in the future.'
    setErrors(e)
    if (Object.keys(e).length) return
    const client = clients.find((c) => c.email === values.clientId)
    if (!client) return setErrors({ clientId: 'Pick a client.' })
    setSubmitting(true)
    setConflict(null)
    try {
      const result = await scheduleDemo({
        productId: values.productId,
        prospect: { name: client.name, email: client.email, ...(client.company ? { company: client.company } : {}), ...(client.jobTitle ? { jobTitle: client.jobTitle } : {}) },
        scheduledFor: when.toISOString(),
        durationMinutes: Number(values.durationMin),
        supportTeamMemberId: 'auto',
        sendInvites: true,
      })
      setOpen(false)
      setCopied(false)
      setBooked(result)
      onBooked()
    } catch (error) {
      setConflict(errorText(error, 'Could not book the demo.'))
    } finally {
      setSubmitting(false)
    }
  }

  const element = (
    <>
      <ScheduleModal
        open={open}
        onClose={() => setOpen(false)}
        products={products.map((p) => ({ id: p.id, name: p.name }))}
        clients={clients.map((c) => ({ id: c.email, name: c.name, company: c.company ?? '' }))}
        values={values}
        onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        errors={errors}
        conflict={conflict}
        onSubmit={() => void submit()}
        submitting={submitting}
      />
      <Modal
        open={!!booked}
        onClose={() => setBooked(null)}
        title="Demo booked"
        description={booked ? `${INVITE_TEXT[booked.invites.prospect]}.${booked.standby ? ` ${booked.standby.name} is on standby.` : ''}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBooked(null)}>Done</Button>
            <Button onClick={() => booked && void navigator.clipboard.writeText(booked.prospectJoinUrl).then(() => setCopied(true)).catch(() => undefined)}>{copied ? 'Copied' : 'Copy client link'}</Button>
          </>
        }
      >
        {booked && <Input label="Client's personal join link (keep it private)" value={booked.prospectJoinUrl} readOnly onFocus={(e) => e.currentTarget.select()} />}
      </Modal>
    </>
  )
  return { open: openWith, element }
}
