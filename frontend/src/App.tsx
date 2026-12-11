import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import LoadingSpinner from '@/components/LoadingSpinner'
import AppLayout from '@/components/AppLayout'
import DashboardPage from '@/pages/DashboardPage'
import DemoRequestPage from '@/pages/DemoRequestPage'
import HumanJoinPage from '@/pages/HumanJoinPage'
import LandingPage from '@/pages/LandingPage'
import NotFoundPage from '@/pages/NotFoundPage'
import ProductDetailsPage from '@/pages/ProductDetailsPage'
import ProductSetupPage from '@/pages/ProductSetupPage'
import TeamMembersPage from '@/pages/TeamMembersPage'
import AnalyticsCallsPage from '@/pages/AnalyticsCallsPage'
import AnalyticsOverviewPage from '@/pages/AnalyticsOverviewPage'
import SessionAnalyticsPage from '@/pages/SessionAnalyticsPage'

// The meeting page pulls in the LiveKit SDK: load it only when a meeting is opened.
const DemoRoomPage = lazy(() => import('@/pages/DemoRoomPage'))

/**
 * Application routes. Shared file: coordinate edits with the other developer.
 * Add one route per page in src/pages as each page is implemented.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      {/* Full-screen meeting, outside the admin layout */}
      <Route path="/join/:id" element={<HumanJoinPage />} />
      <Route
        path="/demo/:id"
        element={
          <Suspense fallback={<LoadingSpinner label="Loading meeting…" />}>
            <DemoRoomPage />
          </Suspense>
        }
      />
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/products/new" element={<ProductSetupPage />} />
        <Route path="/products/:id" element={<ProductDetailsPage />} />
        <Route path="/demo" element={<DemoRequestPage />} />
        <Route path="/team" element={<TeamMembersPage />} />
        <Route path="/analytics" element={<AnalyticsOverviewPage />} />
        <Route path="/analytics/calls" element={<AnalyticsCallsPage />} />
        <Route path="/analytics/sessions/:id" element={<SessionAnalyticsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
