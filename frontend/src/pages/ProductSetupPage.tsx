import { Link, useNavigate } from 'react-router'
import type { CreateProductRequest } from '@metamate/shared'
import ProductForm from '@/components/products/ProductForm'
import { Card, CardContent } from '@/components/ui/card'
import { createProduct } from '@/services/productApi'

/** Navigation state passed to the details page after registration. Contains no form data. */
export interface ProductNotice {
  notice: 'created' | 'reused'
  /** True if the user typed a test login that was NOT saved because the product already existed. */
  credentialsIgnored?: boolean
}

/** Register a product via POST /api/products, then open it. */
export default function ProductSetupPage() {
  const navigate = useNavigate()

  async function handleCreate(request: CreateProductRequest) {
    const { data } = await createProduct(request)
    const state: ProductNotice = data.reusedExisting
      ? { notice: 'reused', credentialsIgnored: request.testUsername !== undefined }
      : { notice: 'created' }
    navigate(`/products/${data.product.id}`, { state })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← Products
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Register a product</h1>
        <p className="text-sm text-muted-foreground">
          Fields marked <span className="text-destructive">*</span> are required. After registering you can start product learning from the product page.
        </p>
      </div>
      <Card>
        <CardContent>
          <ProductForm mode="create" onSubmit={handleCreate} />
        </CardContent>
      </Card>
    </div>
  )
}
