import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { PageLoading } from '@/components/mm/ui'
import { AdminLayout, HomeRedirect, RequireStaff, SupportLayout } from '@/components/shell/Shells'
import AnalyticsOverviewPage from '@/pages/AnalyticsOverviewPage'
import CalendarPage from '@/pages/CalendarPage'
import CallDetailPage from '@/pages/CallDetailPage'
import CallsPage from '@/pages/CallsPage'
import DashboardPage from '@/pages/DashboardPage'
import HumanJoinPage from '@/pages/HumanJoinPage'
import LoginPage from '@/pages/LoginPage'
import NotFoundPage from '@/pages/NotFoundPage'
import PeoplePage from '@/pages/PeoplePage'
import ProductDetailsPage from '@/pages/ProductDetailsPage'
import SupportDashboardPage from '@/pages/SupportDashboardPage'
import SupportTeamPage from '@/pages/SupportTeamPage'

// The meeting page pulls in the LiveKit SDK: load it only when a meeting is opened.
const DemoRoomPage = lazy(() => import('@/pages/DemoRoomPage'))

function LegacyProductRedirect() {
  const { id } = useParams()
  return <Navigate to={`/admin/products/${id ?? ''}`} replace />
}

/**
 * Application routes. Shared file: coordinate edits with the other developer.
 *  - Staff (signed in): /admin/* (Admin only) and /support/* (Support only). The backend re-checks
 *    every request; these guards only choose what to render.
 *  - Prospect / teammate links: /join/:id#invite=… then /demo/:id. No app navigation, no sign-in.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Scoped link pages (prospect and invited teammate) */}
      <Route path="/join/:id" element={<HumanJoinPage />} />
      <Route
        path="/demo/:id"
        element={
          <Suspense fallback={<PageLoading label="Loading meeting…" />}>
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
        <Route path="products" element={<DashboardPage />} />
        <Route path="products/new" element={<Navigate to="/admin/products" replace />} />
        <Route path="products/:id" element={<ProductDetailsPage />} />
        <Route path="people" element={<PeoplePage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="analytics" element={<AnalyticsOverviewPage />} />
        <Route path="analytics/calls" element={<CallsPage />} />
        <Route path="analytics/calls/:id" element={<CallDetailPage scope="admin" />} />
        <Route path="demo" element={<Navigate to="/admin/products" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="/support"
        element={
          <RequireStaff roles={['SUPPORT']}>
            <SupportLayout />
          </RequireStaff>
        }
      >
        <Route index element={<SupportDashboardPage />} />
        <Route path="team" element={<SupportTeamPage />} />
        <Route path="calls/:id" element={<CallDetailPage scope="support" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Old paths */}
      <Route path="/dashboard" element={<Navigate to="/admin/products" replace />} />
      <Route path="/products/new" element={<Navigate to="/admin/products/new" replace />} />
      <Route path="/products/:id" element={<LegacyProductRedirect />} />
      <Route path="/demo" element={<Navigate to="/admin/products" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
