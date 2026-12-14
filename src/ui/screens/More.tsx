import { Link } from 'react-router'
import { Card, ScreenTitle } from '../components/ui'

const LINKS = [
  { to: '/mocks', label: 'Mock tests', hint: 'Scores, percentiles and trends' },
  { to: '/deadlines', label: 'Deadlines', hint: 'Phase goals and your own dates' },
  { to: '/settings', label: 'Settings', hint: 'Hours, exam date, calendar export, backup' },
]

export default function More() {
  return (
    <>
      <ScreenTitle>More</ScreenTitle>
      <ul className="space-y-2">
        {LINKS.map((l) => (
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
