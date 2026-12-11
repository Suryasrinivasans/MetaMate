import { Link, NavLink, Outlet } from 'react-router'
import { cn } from '@/lib/utils'

/** Shell for the admin pages: top navigation + centred content. Only links to features that exist. */
export default function AppLayout() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <nav aria-label="Main" className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4">
          <Link to="/" className="font-semibold tracking-tight">
            MetaMate
          </Link>
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              cn('text-sm text-muted-foreground hover:text-foreground', isActive && 'font-medium text-foreground')
            }
          >
            Products
          </NavLink>
          <NavLink
            to="/demo"
            end
            className={({ isActive }) =>
              cn('text-sm text-muted-foreground hover:text-foreground', isActive && 'font-medium text-foreground')
            }
          >
            Start a demo
          </NavLink>
          <NavLink
            to="/team"
            className={({ isActive }) =>
              cn('text-sm text-muted-foreground hover:text-foreground', isActive && 'font-medium text-foreground')
            }
          >
            Team
          </NavLink>
          <NavLink
            to="/analytics"
            className={({ isActive }) =>
              cn('text-sm text-muted-foreground hover:text-foreground', isActive && 'font-medium text-foreground')
            }
          >
            Analytics
          </NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
