import { NavLink } from 'react-router'

const ITEMS = [
  { to: '/', label: 'Today', icon: '◉' },
  { to: '/plan', label: 'Plan', icon: '▦' },
  { to: '/syllabus', label: 'Syllabus', icon: '☰' },
  { to: '/scoreboard', label: 'Score', icon: '▲' },
  { to: '/more', label: 'More', icon: '⋯' },
]

export function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-md">
        {ITEMS.map((i) => (
          <li key={i.to} className="flex-1">
            <NavLink
              to={i.to}
              end={i.to === '/'}
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center text-xs ${isActive ? 'font-semibold text-indigo-700' : 'text-slate-500'}`
              }
            >
              <span aria-hidden className="text-lg leading-none">
                {i.icon}
              </span>
              {i.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
