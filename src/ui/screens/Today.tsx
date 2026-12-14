import { useAppState } from '../../data/hooks'
import { dayOfWeek } from '../../domain/dates'
import { PLAN_BUCKETS } from '../../domain/types'
import { BannerList } from '../components/Banner'
import { ScoreCompare, WEEKDAY_NAMES } from '../components/ScoreCompare'
import { Button, Card, Loading } from '../components/ui'
import { useLogSheet } from '../log-sheet'

const dateFmt = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

export default function Today() {
  const d = useAppState()
  const log = useLogSheet()
  if (d === undefined) return <Loading />
  if (d === null) return null

  const dow = dayOfWeek(d.today)
  const plan = d.todayPlan
  const planned = plan ? PLAN_BUCKETS.reduce((s, b) => s + plan.minutes[b], 0) : 0
  const pct = planned > 0 ? Math.min(100, Math.round((100 * d.todayMinutes) / planned)) : 0
  const topics = d.todayTopics.filter((t) => plan && (plan.minutes[t.section as 'QA'] ?? 0) > 0)
  const st = d.streak

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">
          {d.daysToExam} {d.daysToExam === 1 ? 'day' : 'days'} to CAT
        </h1>
        <p className="text-sm text-slate-600">{dateFmt(d.today)}</p>
      </header>

      <BannerList banners={d.banners} />

      <ScoreCompare
        current={d.thisWeek}
        previous={d.lastWeek}
        verdict={d.comparison.verdict}
        diff={d.comparison.diff}
        throughDayLabel={WEEKDAY_NAMES[dow - 1]!}
      />

      <Card title="Streak">
        <p className="text-3xl font-bold">{st.current} day streak</p>
        <p className="text-sm text-slate-600">
          Longest {st.longest} · rest token {st.tokenAvailable ? 'available' : 'used'} this week
        </p>
        <p className="mt-1 text-sm font-medium">
          {st.qualifiesToday
            ? 'Streak safe today'
            : `${st.minutesToKeep} min more keeps your streak`}
        </p>
      </Card>

      <Card title="Today's plan">
        {plan ? (
          <>
            {plan.label && <p className="mb-1 font-medium">{plan.label}</p>}
            <ul className="grid grid-cols-2 gap-1 text-sm">
              {PLAN_BUCKETS.map((b) => (
                <li key={b}>
                  {b}: {plan.minutes[b]} min
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <div className="mb-1 text-sm">
                {d.todayMinutes} of {planned} min logged
              </div>
              <div
                role="progressbar"
                aria-label="Today's progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="h-2 rounded bg-slate-200"
              >
                <div className="h-2 rounded bg-indigo-600" style={{ width: `${pct}%` }} />
              </div>
            </div>
            {topics.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm">
                {topics.map((t) => (
                  <li key={t.topicId}>
                    <span className="text-slate-500">{t.section}</span> {t.name}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-600">Nothing planned today.</p>
        )}
        <Button className="mt-3 w-full" onClick={() => log.open()}>
          Log a session
        </Button>
      </Card>
    </div>
  )
}
