import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router'
import { NotFoundPage } from '@/errors/NotFoundPage'
import HumanJoinPage from '@/pages/HumanJoinPage'
import LoginPage from '@/pages/LoginPage'
import { AdminLayout, HomeRedirect, RequireStaff, SupportLayout, homeFor } from '@/routes/shells'
import ProductsRoute from '@/routes/admin/ProductsRoute'
import ProductDetailRoute from '@/routes/admin/ProductDetailRoute'
import PeopleRoute from '@/routes/admin/PeopleRoute'
import CalendarRoute from '@/routes/admin/CalendarRoute'
import { AnalyticsOverviewRoute, CallDetailRoute, CallsRoute } from '@/routes/admin/AnalyticsRoutes'
import SupportDashboardRoute from '@/routes/support/SupportDashboardRoute'
import SupportTeamRoute from '@/routes/support/SupportTeamRoute'
import { useStaffUser } from '@/services/authStore'

// The meeting page pulls in the LiveKit SDK: load it only when a meeting is opened.
const DemoRoomPage = lazy(() => import('@/pages/DemoRoomPage'))

function LegacyProductRedirect() {
  const { id } = useParams()
  return <Navigate to={`/admin/products/${id ?? ''}`} replace />
}

function NotFoundRoute() {
  const navigate = useNavigate()
  const user = useStaffUser()
  return <NotFoundPage onHome={() => navigate(user ? homeFor(user.role) : '/login')} />
}

/**
 * Application routes. Shared file: coordinate edits with the other developer.
 *  - Staff (signed in): /admin/* (Admin only) and /support/* (Support only). The backend re-checks
 *    every request; these guards only choose what to render.
 *  - Prospect / Support links: /join/:id#invite=… then /demo/:id. No app navigation, no sign-in.
 * Screens are the UI team's delivered pages (src/admin, src/support, src/meeting, …) driven by the
 * containers in src/routes.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      <Route path="/join/:id" element={<HumanJoinPage />} />
      <Route
        path="/demo/:id"
        element={
          <Suspense fallback={null}>
            <DemoRoomPage />
          </Suspense>
        }
      />

      <Route
        path="/admin"
        element={
          <RequireStaff roles={['ADMIN']}>
            <AdminLayout />
          </RequireStaff>
        }
      >
        <Route index element={<Navigate to="/admin/products" replace />} />
        <Route path="products" element={<ProductsRoute />} />
        <Route path="products/new" element={<Navigate to="/admin/products" replace />} />
        <Route path="products/:id" element={<ProductDetailRoute />} />
        <Route path="people" element={<PeopleRoute />} />
        <Route path="calendar" element={<CalendarRoute />} />
        <Route path="analytics" element={<AnalyticsOverviewRoute />} />
        <Route path="analytics/calls" element={<CallsRoute />} />
        <Route path="analytics/calls/:id" element={<CallDetailRoute scope="admin" />} />
        <Route path="demo" element={<Navigate to="/admin/products" replace />} />
        <Route path="*" element={<NotFoundRoute />} />
      </Route>

      <Route
        path="/support"
        element={
          <RequireStaff roles={['SUPPORT']}>
            <SupportLayout />
          </RequireStaff>
        }
      >
        <Route index element={<SupportDashboardRoute />} />
        <Route path="team" element={<SupportTeamRoute />} />
        <Route path="calls/:id" element={<CallDetailRoute scope="support" />} />
        <Route path="*" element={<NotFoundRoute />} />
      </Route>

      {/* Old paths */}
      <Route path="/dashboard" element={<Navigate to="/admin/products" replace />} />
      <Route path="/products/new" element={<Navigate to="/admin/products" replace />} />
      <Route path="/products/:id" element={<LegacyProductRedirect />} />
      <Route path="/demo" element={<Navigate to="/admin/products" replace />} />
      <Route path="*" element={<NotFoundRoute />} />
    </Routes>
  )
}
