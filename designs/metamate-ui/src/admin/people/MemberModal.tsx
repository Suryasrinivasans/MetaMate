import type { ExpertCategory } from '@/common/lib/types'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { Select } from '@/common/components/Select'

export interface MemberValues { name: string; email: string; role: string; category: ExpertCategory; topics: string; productIds: string[] }

export interface MemberModalProps {
  open: boolean
  mode: 'add' | 'edit'
  values: MemberValues
  onChange: (patch: Partial<MemberValues>) => void
  products: { id: string; name: string }[]
  errors: Partial<Record<'name' | 'email' | 'role', string>>
  onSave: () => void
  saving: boolean
  onRemove?: () => void
  onClose: () => void
}

const CATS: { value: ExpertCategory; label: string }[] = [
  { value: 'pricing', label: 'Pricing and contracts' }, { value: 'product', label: 'Product and security' },
  { value: 'integration', label: 'Integrations' }, { value: 'sales', label: 'Sales' }, { value: 'ops', label: 'Onboarding and ops' },
]

export function MemberModal(p: MemberModalProps) {
  const toggle = (id: string) => p.onChange({ productIds: p.values.productIds.includes(id) ? p.values.productIds.filter((x) => x !== id) : [...p.values.productIds, id] })
  return (
    <Modal open={p.open} onClose={p.onClose} title={p.mode === 'add' ? 'Add teammate' : `Edit ${p.values.name || 'teammate'}`}
      description="MetaMate pulls teammates into live demos by topic and availability."
      footer={<>{p.mode === 'edit' && p.onRemove && <Button variant="danger" onClick={p.onRemove} style={{ marginRight: 'auto' }}>Remove</Button>}<Button variant="secondary" onClick={p.onClose}>Cancel</Button><Button onClick={p.onSave} loading={p.saving}>{p.mode === 'add' ? 'Add and invite' : 'Save changes'}</Button></>}>
      <div className="mm-grid-2">
        <Input label="Full name" value={p.values.name} onChange={(e) => p.onChange({ name: e.target.value })} error={p.errors.name} />
        <Input label="Work email" type="email" value={p.values.email} onChange={(e) => p.onChange({ email: e.target.value })} error={p.errors.email} disabled={p.mode === 'edit'} hint={p.mode === 'edit' ? 'Email can’t be changed' : undefined} />
        <Input label="Role" value={p.values.role} onChange={(e) => p.onChange({ role: e.target.value })} error={p.errors.role} placeholder="Account Manager" />
        <Select label="Pulled in for" value={p.values.category} onChange={(v) => p.onChange({ category: v })} options={CATS} />
      </div>
      <Input label="Topics" value={p.values.topics} onChange={(e) => p.onChange({ topics: e.target.value })} placeholder="Pricing, contracts" hint="Helps MetaMate pick the right person." />
      <fieldset className="mm-checks"><legend className="mm-label">Products</legend>
        {p.products.map((x) => <label key={x.id} className="mm-check"><input type="checkbox" checked={p.values.productIds.includes(x.id)} onChange={() => toggle(x.id)} /><span>{x.name}</span></label>)}
      </fieldset>
    </Modal>
  )
}
