import { Info } from 'lucide-react'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { Select } from '@/common/components/Select'

export interface ScheduleValues { productId: string; clientId: string; date: string; time: string; durationMin: '30' | '45' | '60' }

export interface ScheduleModalProps {
  open: boolean
  onClose: () => void
  products: { id: string; name: string }[]
  clients: { id: string; name: string; company: string }[]
  values: ScheduleValues
  onChange: (patch: Partial<ScheduleValues>) => void
  errors: Partial<Record<keyof ScheduleValues, string>>
  /** Server reported a clash for the chosen time. */
  conflict: string | null
  onSubmit: () => void
  submitting: boolean
}

/** Admin override for booking a demo by hand. Normal bookings come from the request page via the scheduling agent. */
export function ScheduleModal(p: ScheduleModalProps) {
  return (
    <Modal open={p.open} onClose={p.onClose} title="Book a demo manually" description="The client gets the same invite and join link as an AI-booked demo."
      footer={<><Button variant="secondary" onClick={p.onClose}>Cancel</Button><Button onClick={p.onSubmit} loading={p.submitting}>Book and send invite</Button></>}>
      <p className="mm-notice-inline"><Info size={15} aria-hidden /> MetaMate normally books demos automatically. No one is assigned: the right specialist is pulled in live.</p>
      <div className="mm-grid-2">
        <Select label="Product" value={p.values.productId} onChange={(v) => p.onChange({ productId: v })} options={p.products.map((x) => ({ value: x.id, label: x.name }))} />
        <Select label="Client" value={p.values.clientId} onChange={(v) => p.onChange({ clientId: v })} options={p.clients.map((x) => ({ value: x.id, label: `${x.name} · ${x.company}` }))} />
        <Input label="Date" type="date" value={p.values.date} onChange={(e) => p.onChange({ date: e.target.value })} error={p.errors.date} />
        <Input label="Start time" type="time" value={p.values.time} onChange={(e) => p.onChange({ time: e.target.value })} error={p.errors.time ?? p.conflict} />
      </div>
      <Select label="Length" value={p.values.durationMin} onChange={(v) => p.onChange({ durationMin: v })} options={[{ value: '30', label: '30 minutes' }, { value: '45', label: '45 minutes' }, { value: '60', label: '60 minutes' }]} />
    </Modal>
  )
}
