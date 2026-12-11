import type { ReactNode } from 'react'
import { LayoutDashboard, Users, LogOut } from 'lucide-react'
import { Logo } from '@/common/components/Logo'
import { Avatar } from '@/common/components/Avatar'
import { IconButton } from '@/common/components/IconButton'
import { Pill, availabilityLabel } from '@/common/components/Pill'
import type { Availability } from '@/common/lib/types'

export type SupportSection = 'dashboard' | 'team'

export interface SupportShellProps {
  active: SupportSection
  onNavigate: (section: SupportSection) => void
  user: { name: string; role: string; status: Availability }
  onSignOut: () => void
  children: ReactNode
}

/** Navigation for Support teammates: their dashboard and the read-only team roster. */
export function SupportShell({ active, onNavigate, user, onSignOut, children }: SupportShellProps) {
  return (
    <div className="mm-shell">
      <a href="#mm-main" className="mm-skip">Skip to content</a>
      <header className="mm-topbar">
        <Logo />
        <nav className="mm-topnav" aria-label="Support">
          <button aria-current={active === 'dashboard' ? 'page' : undefined} onClick={() => onNavigate('dashboard')}><LayoutDashboard size={16} aria-hidden />Dashboard</button>
          <button aria-current={active === 'team' ? 'page' : undefined} onClick={() => onNavigate('team')}><Users size={16} aria-hidden />Team</button>
        </nav>
        <div className="mm-topbar__user">
          <Pill tone={user.status}>{availabilityLabel[user.status]}</Pill>
          <Avatar name={user.name} size={30} />
          <div className="mm-topbar__who"><b className="mm-truncate">{user.name}</b><span className="mm-truncate">{user.role}</span></div>
          <IconButton label="Sign out" icon={<LogOut size={16} />} size="sm" plain onClick={onSignOut} />
        </div>
      </header>
      <main id="mm-main" className="mm-shell__main">{children}</main>
    </div>
  )
}
