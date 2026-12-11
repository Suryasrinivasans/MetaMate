import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { Product } from '@metamate/shared'
import { ProductDetailPage } from '@/admin/products/ProductDetailPage'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { Textarea } from '@/common/components/Textarea'
import { Toast } from '@/common/components/Toast'
import { useLoad } from '@/hooks/useLoad'
import { saveJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { ApiClientError } from '@/services/apiClient'
import { getStaffUser } from '@/services/authStore'
import { createDemoSession } from '@/services/demoSessionApi'
import { listClients, listDemos, listTeam } from '@/services/directoryApi'
import { getLearningStatus, getProduct, learnProduct, listKnowledge, listProducts, updateProduct } from '@/services/productApi'
import { errorText } from '@/routes/adapters'
import { toClient, toDemoSummary, toProductCard, toTeamMember } from './data'
import { buildUpdateRequest, splitServerValidation, validate, type FieldErrors, type FormValues } from './productForm'
import { useScheduler } from './useScheduler'

const LEARN_POLL_MS = 3000

const formFrom = (p: Product): FormValues => ({
  name: p.name,
  url: p.url,
  description: p.description,
  allowedDomains: p.allowedDomains.join('\n'),
  demoInstructions: p.demoInstructions ?? '',
  testUsername: '',
  testPassword: '',
})

/** /admin/products/:id: the delivered ProductDetailPage with real data, plus the product settings modal. */
export default function ProductDetailRoute() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [toast, setToast] = useState<string | null>(null)
  const { state, reload } = useLoad(
    async (signal) => {
      const [product, knowledge, demos, team, clients, products, learning] = await Promise.all([
        getProduct(id, signal),
        listKnowledge(id, signal).catch(() => []),
        listDemos(signal),
        listTeam(signal),
        listClients(signal),
        listProducts(signal),
        getLearningStatus(id, signal).catch(() => null),
      ])
      return { product, knowledge, demos, team, clients, products, learning }
    },
    [id],
  )
  const data = state.status === 'ready' ? state.data : null
  const scheduler = useScheduler(data?.products ?? [], data?.clients ?? [], reload)

  // Poll while learning so the status pill flips by itself.
  const learning = data?.product.learningStatus === 'LEARNING'
  useEffect(() => {
    if (!learning) return
    const t = window.setInterval(reload, LEARN_POLL_MS)
    return () => window.clearInterval(t)
  }, [learning, reload])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  // ---------- Settings modal (URL, domains, test login, instructions) ----------
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [form, setForm] = useState<FormValues | null>(null)
  const [formErrors, setFormErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<'learn' | 'test' | null>(null)
  const testing = useRef(false)

  function openSettings() {
    if (!data) return
    setForm(formFrom(data.product))
    setFormErrors({})
    setSettingsOpen(true)
  }

  async function saveSettings() {
    if (!data || !form) return
    const e = validate(form, 'edit')
    setFormErrors(e)
    if (Object.keys(e).length) return
    const request = buildUpdateRequest(form, data.product)
    if (Object.keys(request).length === 0) return setSettingsOpen(false)
    setSaving(true)
    try {
      await updateProduct(id, request)
      setSettingsOpen(false)
      setToast('Product settings saved.')
      reload()
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'VALIDATION_ERROR') setFormErrors(splitServerValidation(error.message).fieldErrors)
      else setFormErrors({ name: errorText(error, 'Could not save.') })
    } finally {
      setSaving(false)
    }
  }

  async function relearn() {
    setBusy('learn')
    try {
      const result = await learnProduct(id, true)
      setToast('reused' in result ? 'MetaMate already knows this product.' : 'MetaMate is learning the product. This takes a few minutes.')
      setSettingsOpen(false)
      reload()
    } catch (error) {
      setToast(errorText(error, 'Could not start learning.'))
    } finally {
      setBusy(null)
    }
  }

  async function testCall() {
    const me = getStaffUser()
    if (!me || !data || testing.current) return
    testing.current = true
    setBusy('test')
    try {
      const { session, joinKey } = await createDemoSession({ productId: id, prospect: { name: me.name, email: me.email, company: 'Internal test' } })
      saveJoinKey(session.id, joinKey)
      const entry: DemoRoomEntryState = { autoJoin: true, productName: data.product.name }
      navigate(`/demo/${session.id}`, { state: entry })
    } catch (error) {
      setToast(errorText(error, 'Could not start the test call.'))
      testing.current = false
      setBusy(null)
    }
  }

  const own = data ? data.demos.filter((d) => d.session.productId === id) : []
  const ownEmails = new Set(own.map((d) => d.prospect.email.toLowerCase()))
  const card = data ? toProductCard(data.product, data.demos, data.team.length) : null
  const kinds = data?.knowledge ?? []

  return (
    <>
      <ProductDetailPage
        product={card}
        learned={data ? { areas: kinds.filter((k) => k.kind === 'PAGE' || k.kind === 'WORKFLOW').length, features: kinds.filter((k) => k.kind === 'FEATURE').length } : undefined}
        team={data ? data.team.map(toTeamMember) : []}
        clients={data ? data.clients.filter((c) => ownEmails.has(c.email.toLowerCase())).map(toClient) : []}
        demos={own.map(toDemoSummary)}
        requestLink="Self-serve request page: not available yet"
        loading={state.status === 'loading'}
        error={state.status === 'error' ? (state.message.includes('not found') ? null : state.message) : null}
        onRetry={reload}
        onBack={() => navigate('/admin/products')}
        onEditUrl={openSettings}
        onCopyRequestLink={() => setToast('There is no self-serve request page yet. Book demos with "Schedule" and share the client link.')}
        onTestCall={() => void testCall()}
        onSchedule={() => scheduler.open(id)}
        onAddMember={() => navigate('/admin/people')}
        onEditMember={() => navigate('/admin/people')}
        onAddClient={() => navigate('/admin/people?tab=clients')}
        onEditClient={() => navigate('/admin/people?tab=clients')}
        onOpenDemo={(demoId) => navigate(`/admin/analytics/calls/${demoId}`)}
      />
      {scheduler.element}
      {form && data && (
        <Modal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          size="lg"
          title="Product settings"
          description={`Learning status: ${data.learning?.learningStatus ?? data.product.learningStatus}${data.product.hasTestCredentials ? ' · test login saved' : ''}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => void relearn()} loading={busy === 'learn'} disabled={learning}>
                {data.product.learningStatus === 'NOT_STARTED' ? 'Learn product' : 'Re-learn product'}
              </Button>
              <Button onClick={() => void saveSettings()} loading={saving}>Save</Button>
            </>
          }
        >
          <div className="mm-col">
            <Input label="Product URL" value={form.url} readOnly hint="The URL can't be changed; create a new product for a different URL." />
            <Input label="Product name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={formErrors.name} />
            <Textarea label="Allowed domains" hint="Extra hostnames MetaMate may open, one per line (e.g. the login page)." value={form.allowedDomains} onChange={(e) => setForm({ ...form, allowedDomains: e.target.value })} error={formErrors.allowedDomains} rows={3} />
            <div className="mm-grid-2">
              <Input label="Test username" autoComplete="off" value={form.testUsername} onChange={(e) => setForm({ ...form, testUsername: e.target.value })} error={formErrors.testUsername} hint={data.product.hasTestCredentials ? 'Saved (encrypted). Enter both fields to replace.' : 'Optional sandbox login.'} />
              <Input label="Test password" type="password" autoComplete="new-password" value={form.testPassword} onChange={(e) => setForm({ ...form, testPassword: e.target.value })} error={formErrors.testPassword} />
            </div>
            <Textarea label="Demo instructions" hint="What MetaMate should focus on or avoid." value={form.demoInstructions} onChange={(e) => setForm({ ...form, demoInstructions: e.target.value })} error={formErrors.demoInstructions} rows={4} />
          </div>
        </Modal>
      )}
      <Toast message={toast} tone="info" />
    </>
  )
}
