import { Link } from 'react-router'
import {
  ChevronRight,
  ClipboardCheck,
  Flag,
  Settings as Cog,
  Cloud,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { Card, ScreenTitle } from '../components/ui'
import { useSync } from '../../sync/SyncProvider'
import { describeSync } from '../components/SyncStatus'

const LINKS: { to: string; label: string; hint: string; Icon: LucideIcon }[] = [
  {
    to: '/mocks',
    label: 'Mock tests',
    hint: 'Scores, percentiles and trends',
    Icon: ClipboardCheck,
  },
  {
    to: '/leaderboard',
    label: 'Leaderboard',
    hint: 'Optional: compare scores with others',
    Icon: Trophy,
  },
  { to: '/deadlines', label: 'Deadlines', hint: 'Phase goals and your own dates', Icon: Flag },
  {
    to: '/settings',
    label: 'Settings',
    hint: 'Hours, exam date, calendar export, backup',
    Icon: Cog,
  },
]

export default function More() {
  const sync = useSync()
  const accountHint = !sync.configured
    ? 'Sync is not set up yet'
    : sync.session === null
      ? 'Sign in to sync your devices'
      : sync.enabled
        ? describeSync(sync.status)
        : 'Signed in, sync is off'
  const links = [
    ...LINKS,
    { to: '/account', label: 'Account & sync', hint: accountHint, Icon: Cloud },
  ]
  return (
    <>
      <ScreenTitle>More</ScreenTitle>
      <ul className="space-y-2">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="block">
              <Card className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                  <l.Icon size={20} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{l.label}</span>
                  <span className="block text-sm text-slate-500">{l.hint}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
