import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Package, Plus } from 'lucide-react'
import type { CreateProductRequest } from '@metamate/shared'
import ProductTile from '@/components/mm/ProductTile'
import { EmptyState, ErrorNote, Modal, PageHead, PageLoading } from '@/components/mm/ui'
import ProductForm from '@/components/products/ProductForm'
import { useLoad } from '@/hooks/useLoad'
import { createProduct, listProducts } from '@/services/productApi'
import type { ProductNotice } from '@/components/products/productNotice'

/** Admin → Products: every product MetaMate can demo. */
export default function DashboardPage() {
  const navigate = useNavigate()
  const { state, reload } = useLoad((signal) => listProducts(signal), [])
  const [creating, setCreating] = useState(false)

  async function handleCreate(request: CreateProductRequest) {
    const { data } = await createProduct(request)
    const notice: ProductNotice = data.reusedExisting ? { notice: 'reused', credentialsIgnored: request.testUsername !== undefined } : { notice: 'created' }
    setCreating(false)
    navigate(`/admin/products/${data.product.id}`, { state: notice })
  }

  const newButton = (
    <button type="button" className="btn" onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> New product
    </button>
  )

  return (
    <>
      <PageHead title="Products" sub="What MetaMate can demo. Open one to teach it the product, schedule demos or start a test call." actions={newButton} />
      {state.status === 'loading' && <PageLoading label="Loading products…" />}
      {state.status === 'error' && <ErrorNote title="Couldn’t load products" message={state.message} action={<button className="ghost" onClick={reload}>Try again</button>} />}
      {state.status === 'ready' &&
        (state.data.length === 0 ? (
          <EmptyState icon={<Package size={22} />} title="No products yet" action={newButton}>
            Add your product’s URL and MetaMate will learn it, then run live demos for your prospects.
          </EmptyState>
        ) : (
          <div className="mm-tiles">
            {state.data.map((p) => (
              <ProductTile key={p.id} product={p} />
            ))}
            <button type="button" className="mm-newtile" onClick={() => setCreating(true)}>
              <Plus size={22} aria-hidden="true" /> New product
            </button>
          </div>
        ))}
      <Modal open={creating} onOpenChange={setCreating} title="New product" description="Registering doesn’t open or learn the product yet." wide>
        <ProductForm mode="create" onSubmit={handleCreate} />
      </Modal>
    </>
  )
}
