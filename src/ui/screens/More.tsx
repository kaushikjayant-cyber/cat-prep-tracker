import { Link } from 'react-router'
import { Card, ScreenTitle } from '../components/ui'
import { useSync } from '../../sync/SyncProvider'
import { describeSync } from '../components/SyncStatus'

const LINKS = [
  { to: '/mocks', label: 'Mock tests', hint: 'Scores, percentiles and trends' },
  { to: '/deadlines', label: 'Deadlines', hint: 'Phase goals and your own dates' },
  { to: '/settings', label: 'Settings', hint: 'Hours, exam date, calendar export, backup' },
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
  const links = [...LINKS, { to: '/account', label: 'Account & sync', hint: accountHint }]
  return (
    <>
      <ScreenTitle>More</ScreenTitle>
      <ul className="space-y-2">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="block">
              <Card>
                <div className="font-medium">{l.label}</div>
                <div className="text-sm text-slate-500">{l.hint}</div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
