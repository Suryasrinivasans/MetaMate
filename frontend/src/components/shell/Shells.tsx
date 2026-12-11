import type { ReactNode } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import type { StaffRole } from '@metamate/shared'
import { BarChart3, CalendarDays, LayoutDashboard, List, LogOut, Package, Settings2, Users } from 'lucide-react'
import { Brand } from '@/components/mm/Logo'
import { clearStaffSession, useStaffUser } from '@/services/authStore'

export const homeFor = (role: StaffRole): string => (role === 'ADMIN' ? '/admin/products' : '/support')

/**
 * UI route guard. The backend independently authorises every request; this only decides which
 * screens to render (and keeps Support out of Admin screens, and signed-out users out of both).
 */
export function RequireStaff({ roles, children }: { roles: readonly StaffRole[]; children: ReactNode }) {
  const user = useStaffUser()
  const location = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />
  return <>{children}</>
}

export function HomeRedirect() {
  const user = useStaffUser()
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />
}

const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '')

function UserMenu() {
  const user = useStaffUser()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <div className="mm-user">
      <span className="mut">
        {user.name} · {user.role === 'ADMIN' ? 'Admin' : 'Support'}
      </span>
      <button
        type="button"
        onClick={() => {
          clearStaffSession()
          navigate('/login', { replace: true })
        }}
      >
        <LogOut size={13} aria-hidden="true" /> Sign out
      </button>
    </div>
  )
}

/** Admin: global nav (Admin · Analytics) + per-area section nav. */
export function AdminLayout() {
  const { pathname } = useLocation()
  const inAnalytics = pathname.startsWith('/admin/analytics')
  return (
    <>
      <header className="gnav">
        <Brand />
        <nav aria-label="Main">
          <NavLink to="/admin/products" className={() => (!inAnalytics ? 'on' : '')}>
            <Settings2 size={14} aria-hidden="true" /> Admin
          </NavLink>{' '}
          <NavLink to="/admin/analytics" className={() => (inAnalytics ? 'on' : '')}>
            <BarChart3 size={14} aria-hidden="true" /> Analytics
          </NavLink>
        </nav>
        <UserMenu />
      </header>
      {inAnalytics ? (
        <nav className="snav" aria-label="Analytics">
          <span className="ttl">Analytics</span>
          <NavLink to="/admin/analytics" end className={navClass}>
            <LayoutDashboard size={15} aria-hidden="true" /> Overview
          </NavLink>
          <NavLink to="/admin/analytics/calls" className={navClass}>
            <List size={15} aria-hidden="true" /> Calls
          </NavLink>
        </nav>
      ) : (
        <nav className="snav" aria-label="Admin">
          <span className="ttl">Admin</span>
          <NavLink to="/admin/products" className={navClass}>
            <Package size={15} aria-hidden="true" /> Products
          </NavLink>
          <NavLink to="/admin/people" className={navClass}>
            <Users size={15} aria-hidden="true" /> People
          </NavLink>
          <NavLink to="/admin/calendar" className={navClass}>
            <CalendarDays size={15} aria-hidden="true" /> Calendar
          </NavLink>
        </nav>
      )}
      <main className={'page' + (pathname.startsWith('/admin/calendar') ? ' wide' : '')}>
        <Outlet />
      </main>
    </>
  )
}

/** Support: their own surfaces only (no Admin nav, no clients, no global analytics). */
export function SupportLayout() {
  return (
    <>
      <header className="gnav">
        <Brand />
        <UserMenu />
      </header>
      <nav className="snav" aria-label="Teammate">
        <span className="ttl">Teammate</span>
        <NavLink to="/support" end className={navClass}>
          <LayoutDashboard size={15} aria-hidden="true" /> My demos
        </NavLink>
        <NavLink to="/support/team" className={navClass}>
          <Users size={15} aria-hidden="true" /> Team
        </NavLink>
      </nav>
      <main className="page">
        <Outlet />
      </main>
    </>
  )
}

/** Prospect / teammate link pages: brand only, no navigation anywhere. */
export function StandaloneShell({ children }: { children: ReactNode }) {
  return (
    <div className="mm-standalone">
      <header className="mm-standalone-top">
        <Brand />
      </header>
      {children}
    </div>
  )
}
