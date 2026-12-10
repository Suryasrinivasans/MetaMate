import { Route, Routes } from 'react-router'
import AppLayout from '@/components/AppLayout'
import DashboardPage from '@/pages/DashboardPage'
import LandingPage from '@/pages/LandingPage'
import NotFoundPage from '@/pages/NotFoundPage'
import ProductDetailsPage from '@/pages/ProductDetailsPage'
import ProductSetupPage from '@/pages/ProductSetupPage'

/**
 * Application routes. Shared file: coordinate edits with the other developer.
 * Add one route per page in src/pages as each page is implemented.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/products/new" element={<ProductSetupPage />} />
        <Route path="/products/:id" element={<ProductDetailsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
