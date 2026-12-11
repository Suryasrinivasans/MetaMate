import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'

export interface ClientValues { name: string; email: string; company: string; productIds: string[] }

export interface ClientModalProps {
  open: boolean
  mode: 'add' | 'edit'
  values: ClientValues
  onChange: (patch: Partial<ClientValues>) => void
  products: { id: string; name: string }[]
  errors: Partial<Record<'name' | 'email' | 'company', string>>
  onSave: () => void
  saving: boolean
  onRemove?: () => void
  onClose: () => void
}

export function ClientModal(p: ClientModalProps) {
  const toggle = (id: string) => p.onChange({ productIds: p.values.productIds.includes(id) ? p.values.productIds.filter((x) => x !== id) : [...p.values.productIds, id] })
  return (
    <Modal open={p.open} onClose={p.onClose} title={p.mode === 'add' ? 'Add client' : `Edit ${p.values.name || 'client'}`}
      description={p.mode === 'add' ? 'We email them the request link so they can book a demo themselves.' : undefined}
      footer={<>{p.mode === 'edit' && p.onRemove && <Button variant="danger" onClick={p.onRemove} style={{ marginRight: 'auto' }}>Remove</Button>}<Button variant="secondary" onClick={p.onClose}>Cancel</Button><Button onClick={p.onSave} loading={p.saving}>{p.mode === 'add' ? 'Add and send invite' : 'Save changes'}</Button></>}>
      <Input label="Work email" type="email" value={p.values.email} onChange={(e) => p.onChange({ email: e.target.value })} error={p.errors.email} disabled={p.mode === 'edit'} autoFocus={p.mode === 'add'} />
      <div className="mm-grid-2">
        <Input label="Full name" value={p.values.name} onChange={(e) => p.onChange({ name: e.target.value })} error={p.errors.name} />
        <Input label="Company" value={p.values.company} onChange={(e) => p.onChange({ company: e.target.value })} error={p.errors.company} />
      </div>
      <fieldset className="mm-checks"><legend className="mm-label">Can request demos of</legend>
        {p.products.map((x) => <label key={x.id} className="mm-check"><input type="checkbox" checked={p.values.productIds.includes(x.id)} onChange={() => toggle(x.id)} /><span>{x.name}</span></label>)}
      </fieldset>
    </Modal>
  )
}
