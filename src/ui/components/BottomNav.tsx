import { NavLink } from 'react-router'
import { BookOpen, CalendarDays, Ellipsis, House, TrendingUp, type LucideIcon } from 'lucide-react'

const ITEMS: { to: string; label: string; Icon: LucideIcon }[] = [
  { to: '/', label: 'Today', Icon: House },
  { to: '/plan', label: 'Plan', Icon: CalendarDays },
  { to: '/syllabus', label: 'Syllabus', Icon: BookOpen },
  { to: '/scoreboard', label: 'Score', Icon: TrendingUp },
  { to: '/more', label: 'More', Icon: Ellipsis },
]

export function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-md px-2">
        {ITEMS.map(({ to, label, Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `group flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  isActive ? 'text-indigo-700' : 'text-slate-500'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'bg-indigo-100' : 'group-active:bg-slate-100'
                    }`}
                  >
                    <Icon size={20} strokeWidth={isActive ? 2.4 : 1.9} aria-hidden />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
