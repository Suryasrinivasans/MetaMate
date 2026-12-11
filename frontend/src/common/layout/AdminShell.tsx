import type { ReactNode } from 'react'
import { Package, Users, CalendarDays, BarChart3, LogOut } from 'lucide-react'
import { Logo } from '@/common/components/Logo'
import { Avatar } from '@/common/components/Avatar'
import { IconButton } from '@/common/components/IconButton'

export type AdminSection = 'products' | 'people' | 'calendar' | 'analytics'

export interface AdminShellProps {
  active: AdminSection
  onNavigate: (section: AdminSection) => void
  user: { name: string; email: string }
  onSignOut: () => void
  children: ReactNode
}

const NAV: { key: AdminSection; label: string; icon: ReactNode }[] = [
  { key: 'products', label: 'Products', icon: <Package size={16} aria-hidden /> },
  { key: 'people', label: 'People', icon: <Users size={16} aria-hidden /> },
  { key: 'calendar', label: 'Calendar', icon: <CalendarDays size={16} aria-hidden /> },
  { key: 'analytics', label: 'Analytics', icon: <BarChart3 size={16} aria-hidden /> },
]

/** Top navigation for Admin. Access control happens on the server; this only renders. */
export function AdminShell({ active, onNavigate, user, onSignOut, children }: AdminShellProps) {
  return (
    <div className="mm-shell">
      <a href="#mm-main" className="mm-skip">Skip to content</a>
      <header className="mm-topbar">
        <Logo />
        <nav className="mm-topnav" aria-label="Admin">
          {NAV.map((n) => (
            <button key={n.key} aria-current={active === n.key ? 'page' : undefined} onClick={() => onNavigate(n.key)}>{n.icon}{n.label}</button>
          ))}
        </nav>
        <div className="mm-topbar__user">
          <Avatar name={user.name} size={30} />
          <div className="mm-topbar__who"><b className="mm-truncate">{user.name}</b><span className="mm-truncate">Admin</span></div>
          <IconButton label="Sign out" icon={<LogOut size={16} />} size="sm" plain onClick={onSignOut} />
        </div>
      </header>
      <main id="mm-main" className="mm-shell__main">{children}</main>
    </div>
  )
}
