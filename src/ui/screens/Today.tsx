import { Flame, Plus } from 'lucide-react'
import { useAppState } from '../../data/hooks'
import { dayOfWeek } from '../../domain/dates'
import { PLAN_BUCKETS, type PlanBucket } from '../../domain/types'
import { BannerList } from '../components/Banner'
import { Ring } from '../components/Ring'
import { ScoreCompare, WEEKDAY_NAMES } from '../components/ScoreCompare'
import { Loading } from '../components/ui'
import { useLogSheet } from '../log-sheet'
import { SECTION_STYLE } from '../section-colors'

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
  const buckets = plan ? PLAN_BUCKETS.filter((b) => plan.minutes[b] > 0) : []

  return (
    <div className="space-y-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-500">{dateFmt(d.today)}</p>
          <div
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${
              st.current > 0 ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Flame size={16} aria-hidden />
            <span>{st.current} day streak</span>
          </div>
        </div>
        <h1 className="mt-1 text-[2.4rem] font-semibold leading-none">
          {d.daysToExam} {d.daysToExam === 1 ? 'day' : 'days'} to CAT
        </h1>
      </header>

      <BannerList banners={d.banners} />

      <section
        aria-labelledby="today-plan"
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_1px_0_rgba(60,40,10,0.04)]"
      >
        <h2
          id="today-plan"
          className="mb-4 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500"
        >
          Today's plan
        </h2>
        {plan ? (
          <>
            <div className="flex items-center gap-5">
              <Ring value={pct} label="Today's progress">
                <span className="font-[family-name:var(--font-display)] text-3xl font-semibold leading-none">
                  {pct}%
                </span>
                <span className="mt-1 text-[11px] text-slate-500">of today</span>
              </Ring>
              <div className="min-w-0 flex-1">
                {plan.label && <p className="mb-2 font-semibold">{plan.label}</p>}
                <ul className="space-y-1.5">
                  {buckets.map((b: PlanBucket) => (
                    <li key={b} className="flex items-center gap-2 text-sm">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${SECTION_STYLE[b].dot}`}
                        aria-hidden
                      />
                      <span className="font-medium">{b}</span>
                      <span className="text-slate-500">{plan.minutes[b]} min</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="mt-4 text-sm text-slate-600">
              {d.todayMinutes} of {planned} min logged
            </p>
            <p className="mt-0.5 text-sm font-semibold">
              {st.qualifiesToday
                ? 'Streak safe today'
                : `${st.minutesToKeep} min more keeps your streak`}
            </p>
            {topics.length > 0 && (
              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
                  This week's focus
                </p>
                <ul className="space-y-2">
                  {topics.map((t) => (
                    <li key={t.topicId} className="flex items-center gap-3 text-[15px]">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${SECTION_STYLE[t.section as PlanBucket]?.dot ?? 'bg-slate-400'}`}
                        aria-hidden
                      />
                      <span className="flex-1">{t.name}</span>
                      <span className="text-xs font-medium text-slate-400">{t.section}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-600">Nothing planned today.</p>
        )}
        <button
          type="button"
          onClick={() => log.open()}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 text-base font-semibold text-white transition-all hover:bg-indigo-700 active:scale-[0.98]"
        >
          <Plus size={20} strokeWidth={2.6} aria-hidden />
          Log a session
        </button>
      </section>

      <ScoreCompare
        current={d.thisWeek}
        previous={d.lastWeek}
        verdict={d.comparison.verdict}
        diff={d.comparison.diff}
        throughDayLabel={WEEKDAY_NAMES[dow - 1]!}
      />

      <p className="px-1 text-center text-xs text-slate-400">
        Longest streak {st.longest} · rest day {st.tokenAvailable ? 'available' : 'used'} this week
      </p>
    </div>
  )
}
