import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button, Card, Loading, ScreenTitle } from '../components/ui'
import { useToast } from '../components/Toast'
import { repo } from '../../data/repo'
import { planStore, META } from '../../data/plan-store'
import { usePlanWeeks, useSettings, useTopics, useMeta, useToday } from '../../data/hooks'
import { addDays, weekStart } from '../../domain/dates'
import type { PhaseOverflow } from '../../domain/plan'
import { PLAN_BUCKETS, STAGES, type Topic } from '../../domain/types'
import {
  dowLabel,
  shortDate,
  StageChip,
  sumBuckets,
  totalMinutes,
  weekRangeText,
} from './Plan.parts'

function useSessionsLive() {
  return useLiveQuery(() => repo.listSessions(), [])
}

export default function Plan() {
  const today = useToday()
  const settings = useSettings()
  const weeks = usePlanWeeks()
  const topics = useTopics()
  const sessions = useSessionsLive()
  const overflow = useMeta<PhaseOverflow[]>(META.overflow)
  const reflowText = useMeta<string>(META.reflowText)
  const toast = useToast()
  const [picked, setPicked] = useState<string | null>(null)
  const [summary, setSummary] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const topicById = useMemo(() => new Map((topics ?? []).map((t) => [t.id, t as Topic])), [topics])

  if (settings === undefined || !weeks || !topics || !sessions) return <Loading />
  if (settings === null || weeks.length === 0) {
    return (
      <>
        <ScreenTitle>Plan</ScreenTitle>
        <p className="text-slate-600">Set up your plan first to see your weeks here.</p>
      </>
    )
  }

  const starts = weeks.map((w) => w.weekStart)
  const current = weekStart(today)
  const fallback =
    current < starts[0]!
      ? starts[0]!
      : current > starts[starts.length - 1]!
        ? starts[starts.length - 1]!
        : current
  const selected = picked && starts.includes(picked) ? picked : fallback
  const idx = starts.indexOf(selected)
  const week = weeks[idx]!
  const phase = settings.phases.find((p) => p.id === week.phaseId)
  const planned = sumBuckets(week.days.map((d) => d.minutes))
  const plannedTotal = totalMinutes(planned)
  const weekEnd = addDays(selected, 6)
  const logged = sessions
    .filter((s) => s.date >= selected && s.date <= weekEnd)
    .reduce((n, s) => n + s.minutes, 0)
  const isPast = weekEnd < today
  const risk = (overflow ?? []).find((o) => o.phaseId === week.phaseId)
  const shownReflow = summary ?? reflowText

  async function replan() {
    setBusy(true)
    try {
      const text = await planStore.replanNow(today)
      setSummary(text)
      toast.show(text)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <ScreenTitle>Plan</ScreenTitle>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          aria-label="Previous week"
          disabled={idx <= 0}
          onClick={() => setPicked(starts[idx - 1]!)}
        >
          ‹
        </Button>
        <Button
          variant="secondary"
          disabled={selected === fallback}
          onClick={() => setPicked(null)}
        >
          This week
        </Button>
        <Button
          variant="secondary"
          aria-label="Next week"
          disabled={idx >= starts.length - 1}
          onClick={() => setPicked(starts[idx + 1]!)}
        >
          ›
        </Button>
      </div>
      <p className="font-medium" data-testid="week-header">
        {`Week of ${weekRangeText(selected)} · Phase ${week.phaseId} ${phase?.name ?? ''} · week ${idx + 1} of ${weeks.length}`}
      </p>

      {phase && (
        <p className="text-sm text-slate-600">
          Phase {phase.id} {phase.name}: {shortDate(phase.from)} {phase.from.slice(0, 4)} to{' '}
          {shortDate(phase.to)} {phase.to.slice(0, 4)}. Target stage: {STAGES[phase.targetStage]}.
        </p>
      )}

      {risk && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <p className="font-semibold">At risk</p>
          <p>{`${risk.topicCount} ${risk.topicCount === 1 ? 'topic' : 'topics'} / ${risk.hours} hours over capacity`}</p>
          <p>
            Phase deadlines don&apos;t move automatically, so these topics may miss the phase end.
          </p>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Logged {logged} of {plannedTotal} min
          </span>
          {isPast && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
              Completed
            </span>
          )}
          {week.mockDays.length > 0 && (
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
              {week.mockDays.length} {week.mockDays.length === 1 ? 'mock day' : 'mock days'}
            </span>
          )}
        </div>
      </Card>

      <Card title="Days">
        <ul aria-label="Days" className="divide-y divide-slate-100">
          {week.days.map((d, i) => {
            const isToday = d.date === today
            return (
              <li
                key={d.date}
                data-testid="plan-day"
                aria-current={isToday ? 'date' : undefined}
                className={`py-2 ${isToday ? 'rounded-lg bg-indigo-50 px-2' : ''}`}
              >
                <div className="flex justify-between text-sm font-medium">
                  <span>
                    {dowLabel(i)} {shortDate(d.date)}
                    {isToday && ' (today)'}
                  </span>
                  <span>{totalMinutes(d.minutes)} min</span>
                </div>
                {d.label && <div className="text-sm text-violet-700">{d.label}</div>}
                <div className="text-xs text-slate-600">
                  {PLAN_BUCKETS.filter((b) => d.minutes[b] > 0)
                    .map((b) => `${b} ${d.minutes[b]}`)
                    .join(' · ') || 'Rest'}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>

      <Card title="Week totals">
        <ul className="grid grid-cols-2 gap-1 text-sm">
          {PLAN_BUCKETS.map((b) => (
            <li key={b} data-testid={`total-${b}`}>
              {b} {planned[b]} min
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Topics this week">
        {week.assignments.length === 0 ? (
          <p className="text-sm text-slate-500">No topics assigned.</p>
        ) : (
          <ul className="space-y-1">
            {week.assignments.map((a, i) => {
              const t = topicById.get(a.topicId)
              return (
                <li
                  key={`${a.topicId}-${i}`}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {t?.name ?? 'Unknown topic'}{' '}
                    <span className="text-slate-500">({a.section})</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {a.minutes} min <StageChip stage={t?.stage ?? 0} />
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title="Due this week">
        {week.dueTopicIds.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing due this week.</p>
        ) : (
          <ul aria-label="Due this week" className="space-y-1">
            {week.dueTopicIds.map((id) => {
              const t = topicById.get(id)
              return (
                <li key={id} className="flex items-center justify-between gap-2 text-sm">
                  <span>{t?.name ?? 'Unknown topic'}</span>
                  <span className="flex items-center gap-2">
                    <StageChip stage={t?.stage ?? 0} />
                    {phase && (
                      <span className="text-xs text-slate-500">
                        target {STAGES[phase.targetStage]}
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title="Re-plan">
        <Button onClick={replan} disabled={busy}>
          Re-plan now
        </Button>
        {summary && (
          <p role="status" className="mt-2 text-sm">
            {summary}
          </p>
        )}
        {!summary && shownReflow && (
          <p className="mt-2 text-sm text-slate-600">Last re-plan: {shownReflow}</p>
        )}
      </Card>
    </div>
  )
}
