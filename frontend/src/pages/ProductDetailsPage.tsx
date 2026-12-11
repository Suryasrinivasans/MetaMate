import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookOpen, CalendarPlus, ExternalLink, RefreshCw, Video } from 'lucide-react'
import type { Product, UpdateProductRequest } from '@metamate/shared'
import { learningLabel } from '@/components/mm/ProductTile'
import { SessionStatusPill } from '@/components/mm/status'
import ScheduleModal from '@/components/mm/ScheduleModal'
import { EmptyState, ErrorNote, PageLoading, Pill, Spinner, useToast, type PillTone } from '@/components/mm/ui'
import ProductForm from '@/components/products/ProductForm'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime } from '@/lib/format'
import { saveJoinKey, type DemoRoomEntryState } from '@/lib/joinKeyStore'
import { ApiClientError } from '@/services/apiClient'
import { getStaffUser } from '@/services/authStore'
import { createDemoSession } from '@/services/demoSessionApi'
import { listDemos } from '@/services/directoryApi'
import { getLearningStatus, getProduct, learnProduct, listKnowledge, updateProduct, type LearningStatus } from '@/services/productApi'
import type { ProductNotice } from '@/components/products/productNotice'

const LEARN_TONE: Record<Product['learningStatus'], PillTone> = { NOT_STARTED: 'off', LEARNING: 'blue', COMPLETED: 'ok', FAILED: 'bad' }
const LEARN_POLL_MS = 3000

/** Admin → product: learning, knowledge, scheduled demos, test call and settings. */
export default function ProductDetailsPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const [notice] = useState<ProductNotice | null>(() => (location.state as ProductNotice | null) ?? null)
  const product = useLoad((signal) => getProduct(id, signal), [id])
  const [learning, setLearning] = useState<LearningStatus | null>(null)
  const knowledge = useLoad((signal) => listKnowledge(id, signal), [id, learning?.knowledgeCount, learning?.learningStatus])
  const demos = useLoad((signal) => listDemos(signal), [id])
  const [scheduling, setScheduling] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'learn' | 'test' | null>(null)

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  // Learning status from the server; polled only while a run is in progress.
  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    const tick = () =>
      getLearningStatus(id, controller.signal)
        .then((s) => {
          setLearning(s)
          if (s.learningStatus === 'LEARNING') timer = window.setTimeout(tick, LEARN_POLL_MS)
          else product.reload()
        })
        .catch(() => undefined)
    void tick()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, busy === 'learn'])

  async function startLearning(force: boolean) {
    setBusy('learn')
    try {
      const result = await learnProduct(id, force)
      if ('reused' in result) toast(`Knowledge is up to date (${result.items} items). Use “Learn again” to refresh it.`)
      else toast('MetaMate started learning the product.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not start learning.')
    } finally {
      setBusy(null)
    }
  }

  async function testCall(p: Product) {
    const me = getStaffUser()
    if (!me) return
    setBusy('test')
    try {
      const { session, joinKey } = await createDemoSession({ productId: p.id, prospect: { name: me.name, email: me.email, company: 'Internal test' } })
      saveJoinKey(session.id, joinKey)
      const state: DemoRoomEntryState = { autoJoin: true, productName: p.name }
      navigate(`/demo/${session.id}`, { state })
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : 'Could not start the test call.')
      setBusy(null)
    }
  }

  async function handleUpdate(request: UpdateProductRequest) {
    product.set(await updateProduct(id, request))
    setEditing(false)
    toast('Changes saved')
  }

  const back = (
    <Link to="/admin/products" className="link sm row" style={{ gap: 6, marginBottom: 12, display: 'inline-flex' }}>
      <ArrowLeft size={14} /> Products
    </Link>
  )
  if (product.state.status === 'loading') return <PageLoading label="Loading product…" />
  if (product.state.status === 'error') return <>{back}<ErrorNote title="Couldn’t load the product" message={product.state.message} /></>
  const p = product.state.data
  const status = learning?.learningStatus ?? p.learningStatus
  const productDemos = demos.state.status === 'ready' ? demos.state.data.filter((d) => d.session.productId === p.id) : []

  return (
    <>
      {back}
      <div className="mm-pagehead">
        <div style={{ minWidth: 0 }}>
          <h1 className="h1">{p.name}</h1>
          <a href={p.url} target="_blank" rel="noreferrer noopener" className="mut row" style={{ gap: 6, display: 'inline-flex' }}>
            {p.url} <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
        <div className="mm-pagehead-actions">
          <button type="button" className="ghost" onClick={() => void testCall(p)} disabled={busy !== null} title="Starts a real demo with you as the prospect (uses the live agent and browser)">
            <Video size={15} style={{ verticalAlign: -3 }} /> {busy === 'test' ? 'Starting…' : 'Test call'}
          </button>
          <button type="button" className="btn" onClick={() => setScheduling(true)}>
            <CalendarPlus size={15} style={{ verticalAlign: -3 }} /> Schedule demo
          </button>
        </div>
      </div>

      {notice?.notice === 'created' && <p className="mm-note" role="status">Product registered. Teach MetaMate the product below before the first demo.</p>}
      {notice?.notice === 'reused' && (
        <p className="mm-note" role="status">
          This URL was already registered, so the existing product and its knowledge were kept; nothing you entered was saved.
          {notice.credentialsIgnored && ' The test login you entered was not saved either; replace it in Settings if needed.'}
        </p>
      )}

      <div className="grid2" style={{ marginTop: 8 }}>
        <div className="mm-stack">
          <section className="card" aria-labelledby="learn-h">
            <div className="mm-cardhead">
              <h2 id="learn-h" className="h3">
                What MetaMate knows
              </h2>
              <Pill tone={LEARN_TONE[status]}>{learningLabel(status)}</Pill>
            </div>
            {status === 'LEARNING' ? (
              <Spinner label="MetaMate is exploring the product. This usually takes a few minutes." />
            ) : (
              <dl className="mm-kv">
                <dt>Knowledge items</dt>
                <dd>
                  {learning?.knowledgeCount ?? '…'}
                  {learning?.partial ? ' (some pages couldn’t be analysed)' : ''}
                </dd>
                <dt>Last learned</dt>
                <dd>{p.lastLearnedAt ? formatDateTime(p.lastLearnedAt) : 'Never'}</dd>
                <dt>Test login</dt>
                <dd>{p.hasTestCredentials ? 'Saved (never shown)' : 'None'}</dd>
              </dl>
            )}
            {status === 'FAILED' && <p className="mm-field-error">The last learning run failed. Check the URL and test login, then try again.</p>}
            <div className="row" style={{ gap: 10, marginTop: 14 }}>
              <button type="button" className="btn" disabled={busy !== null || status === 'LEARNING'} onClick={() => void startLearning(status === 'COMPLETED')}>
                {status === 'COMPLETED' ? <RefreshCw size={15} style={{ verticalAlign: -3 }} /> : <BookOpen size={15} style={{ verticalAlign: -3 }} />}{' '}
                {status === 'COMPLETED' ? 'Learn again' : 'Learn the product'}
              </button>
              <span className="fine mut">Opens the product in a cloud browser and reads its pages.</span>
            </div>
            {knowledge.state.status === 'ready' && knowledge.state.data.length > 0 && (
              <ul className="mm-klist" style={{ padding: 0, marginTop: 16 }}>
                {knowledge.state.data.slice(0, 12).map((k) => (
                  <li key={k.id}>
                    <span className="pill off">{k.kind.charAt(0) + k.kind.slice(1).toLowerCase()}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{k.title}</div>
                      <div className="fine mut" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {k.content}
                      </div>
                    </div>
                  </li>
                ))}
                {knowledge.state.data.length > 12 && <li className="fine mut">and {knowledge.state.data.length - 12} more</li>}
              </ul>
            )}
          </section>

          <section aria-labelledby="demos-h">
            <div className="mm-cardhead">
              <h2 id="demos-h" className="h3">
                Demos of this product
              </h2>
            </div>
            {demos.state.status === 'loading' && <Spinner />}
            {demos.state.status === 'error' && <ErrorNote message={demos.state.message} />}
            {demos.state.status === 'ready' &&
              (productDemos.length === 0 ? (
                <EmptyState icon={<CalendarPlus size={20} />} title="No demos yet" action={<button className="btn" onClick={() => setScheduling(true)}>Schedule demo</button>}>
                  Schedule one and MetaMate gives you a personal link for the prospect.
                </EmptyState>
              ) : (
                <div className="mm-tablewrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>When</th>
                        <th>Standby</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productDemos.map((d) => (
                        <tr key={d.session.id} className="click" onClick={() => navigate(`/admin/analytics/calls/${d.session.id}`)}>
                          <td>
                            <b>{d.prospect.name}</b>
                            <div className="fine mut">{d.prospect.company ?? d.prospect.email}</div>
                          </td>
                          <td>{formatDateTime(d.session.scheduledFor ?? d.session.createdAt)}</td>
                          <td>{d.standby?.name ?? <span className="mut">None</span>}</td>
                          <td><SessionStatusPill status={d.session.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </section>
        </div>

        <section className="card" aria-labelledby="settings-h">
          <div className="mm-cardhead">
            <h2 id="settings-h" className="h3">
              Settings
            </h2>
            {!editing && (
              <button type="button" className="ghost" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
          </div>
          {editing ? (
            <ProductForm key={p.updatedAt} mode="edit" product={p} onSubmit={handleUpdate} />
          ) : (
            <dl className="mm-kv" style={{ gridTemplateColumns: '1fr' }}>
              <dt>Description</dt>
              <dd>{p.description || <span className="mut">None</span>}</dd>
              <dt>Allowed domains</dt>
              <dd>{p.allowedDomains.length ? p.allowedDomains.join(', ') : <span className="mut">Only the product’s own domain</span>}</dd>
              <dt>Demo instructions</dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>{p.demoInstructions || <span className="mut">None</span>}</dd>
              <dt>Logo</dt>
              <dd>
                <span className="mm-unavailable">Logo upload is coming soon</span>
              </dd>
            </dl>
          )}
        </section>
      </div>
      <ScheduleModal open={scheduling} onOpenChange={setScheduling} productId={p.id} onScheduled={() => demos.reload()} />
    </>
  )
}
