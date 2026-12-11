import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import type { MeResponse, StaffRole } from '@metamate/shared'
import { AdminShell, type AdminSection } from '@/common/layout/AdminShell'
import { SupportShell, type SupportSection } from '@/common/layout/SupportShell'
import { clearStaffSession, useStaffUser } from '@/services/authStore'
import { getMe } from '@/services/directoryApi'
import { roleLabel, toAvailability } from '@/routes/adapters'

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

function useSignOut() {
  const navigate = useNavigate()
  return () => {
    clearStaffSession()
    navigate('/login', { replace: true })
  }
}

export function AdminLayout() {
  const user = useStaffUser()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const signOut = useSignOut()
  const section = (pathname.split('/')[2] ?? 'products') as AdminSection
  return (
    <AdminShell active={section} onNavigate={(s) => navigate(`/admin/${s}`)} user={{ name: user?.name ?? '', email: user?.email ?? '' }} onSignOut={signOut}>
      <Outlet />
    </AdminShell>
  )
}

export interface SupportOutlet {
  me: MeResponse | null
  meError: string | null
  reloadMe: () => void
  setMe: (me: MeResponse) => void
}
export const useSupportOutlet = () => useOutletContext<SupportOutlet>()

export function SupportLayout() {
  const user = useStaffUser()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const signOut = useSignOut()
  const [me, setMe] = useState<MeResponse | null>(null)
  const [meError, setMeError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reloadMe = useCallback(() => setTick((t) => t + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    getMe(controller.signal)
      .then((m) => {
        setMe(m)
        setMeError(null)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setMeError(error instanceof Error ? error.message : 'Could not load your profile.')
      })
    return () => controller.abort()
  }, [tick])
  const section: SupportSection = pathname.startsWith('/support/team') ? 'team' : 'dashboard'
  const member = me?.teamMember
  return (
    <SupportShell
      active={section}
      onNavigate={(s) => navigate(s === 'team' ? '/support/team' : '/support')}
      user={{ name: user?.name ?? '', role: member ? roleLabel(member.role) : 'Support', status: member ? toAvailability(member.availabilityStatus) : 'offline' }}
      onSignOut={signOut}
    >
      <Outlet context={{ me, meError, reloadMe, setMe } satisfies SupportOutlet} />
    </SupportShell>
  )
}
