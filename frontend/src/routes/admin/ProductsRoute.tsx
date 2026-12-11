import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ProductsPage } from '@/admin/products/ProductsPage'
import { NewProductModal, type NewProductValues } from '@/admin/products/NewProductModal'
import { useLoad } from '@/hooks/useLoad'
import { createProduct, getLearningStatus, learnProduct, listProducts } from '@/services/productApi'
import { listDemos, listTeam } from '@/services/directoryApi'
import { errorText } from '@/routes/adapters'
import { saveProductTone, toProductCard } from './data'
import { splitServerValidation, validate } from './productForm'
import { ApiClientError } from '@/services/apiClient'

const LEARN_POLL_MS = 3000

/** /admin/products: the delivered ProductsPage and NewProductModal with real data and real learning. */
export default function ProductsRoute() {
  const navigate = useNavigate()
  const { state, reload } = useLoad(async (signal) => {
    const [products, demos, team] = await Promise.all([listProducts(signal), listDemos(signal), listTeam(signal)])
    return products.map((p) => toProductCard(p, demos, team.length))
  }, [])

  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<NewProductValues>({ name: '', url: '', tone: 'orange' })
  const [errors, setErrors] = useState<Partial<Record<'name' | 'url', string>>>({})
  const [submitting, setSubmitting] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null)
  // Learning has no per-step progress in the backend: step 0 while learning, 5 when done.
  const [learningStep, setLearningStep] = useState<number | null>(null)
  const [learnError, setLearnError] = useState<string | null>(null)
  const pollRef = useRef<number>(0)

  useEffect(() => () => window.clearInterval(pollRef.current), [])

  function pollLearning(id: string) {
    window.clearInterval(pollRef.current)
    pollRef.current = window.setInterval(() => {
      getLearningStatus(id)
        .then((s) => {
          if (s.learningStatus === 'COMPLETED') {
            window.clearInterval(pollRef.current)
            setLearningStep(5)
            reload()
          } else if (s.learningStatus === 'FAILED') {
            window.clearInterval(pollRef.current)
            setLearnError('MetaMate could not learn this product. Check the URL and test login, then try again.')
          }
        })
        .catch(() => undefined)
    }, LEARN_POLL_MS)
  }

  async function startLearning(id: string) {
    setLearnError(null)
    setLearningStep(0)
    try {
      const result = await learnProduct(id)
      if ('reused' in result) {
        setLearningStep(5)
        reload()
      } else pollLearning(id)
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'LEARNING_IN_PROGRESS') pollLearning(id)
      else setLearnError(errorText(error, 'Could not start learning.'))
    }
  }

  async function submit() {
    const e = validate({ name: values.name, url: values.url, description: '', allowedDomains: '', demoInstructions: '', testUsername: '', testPassword: '' }, 'create')
    const fieldErrors = { name: e.name, url: e.url }
    setErrors(fieldErrors)
    if (e.name || e.url) return
    setSubmitting(true)
    try {
      const { data } = await createProduct({ name: values.name.trim(), url: values.url.trim() })
      saveProductTone(data.product.id, values.tone)
      setCreatedId(data.product.id)
      reload()
      void startLearning(data.product.id)
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'VALIDATION_ERROR') {
        const { fieldErrors: f, rest } = splitServerValidation(error.message)
        setErrors({ name: f.name ?? (rest.length ? rest.join(' ') : undefined), url: f.url })
      } else setErrors({ url: errorText(error, 'Could not create the product.') })
    } finally {
      setSubmitting(false)
    }
  }

  function close() {
    setOpen(false)
    window.clearInterval(pollRef.current)
    setTimeout(() => {
      setValues({ name: '', url: '', tone: 'orange' })
      setErrors({})
      setCreatedId(null)
      setLearningStep(null)
      setLearnError(null)
    }, 0)
    reload()
  }

  return (
    <>
      <ProductsPage
        products={state.status === 'ready' ? state.data : []}
        loading={state.status === 'loading'}
        error={state.status === 'error' ? state.message : null}
        onCreate={() => setOpen(true)}
        onOpen={(id) => navigate(`/admin/products/${id}`)}
        onRetry={reload}
      />
      <NewProductModal
        open={open}
        onClose={close}
        values={values}
        onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        errors={errors}
        onSubmit={() => void submit()}
        submitting={submitting}
        learningStep={learningStep}
        learnError={learnError}
        onRetry={() => createdId && void startLearning(createdId)}
        onDone={() => createdId && navigate(`/admin/products/${createdId}`)}
      />
    </>
  )
}
