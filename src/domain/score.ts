/**
 * Weekly score and week-over-week comparison (spec B9, plan T8). Pure functions.
 * Effort, coverage and results are stored unrounded; only `score` is rounded (1 dp).
 */
import { addDays } from './dates'
import type {
  LocalDate,
  Mock,
  PhaseId,
  PlanWeek,
  ScoreBreakdown,
  Session,
  StageEvent,
  Verdict,
  Weekday,
} from './types'

export interface WeekScoreInput {
  planWeek: PlanWeek | undefined
  weekStart: LocalDate
  throughDay: Weekday
  sessions: Session[]
  stageEvents: StageEvent[]
  mocks: Mock[]
  phaseId: PhaseId
}

const round1 = (n: number): number => Math.round(n * 10) / 10

function sumBuckets(m: PlanWeek['days'][number]['minutes']): number {
  return m.QA + m.DILR + m.VARC + m.Revision
}

export function weekScore(input: WeekScoreInput): ScoreBreakdown {
  const { planWeek, weekStart, throughDay, phaseId } = input
  const end = addDays(weekStart, throughDay - 1)
  const inRange = (d: LocalDate): boolean => d >= weekStart && d <= end

  const sessions = input.sessions.filter((s) => !s.deleted && inRange(s.date))
  const events = input.stageEvents.filter((e) => !e.deleted && inRange(e.date))
  const mocks = input.mocks.filter((m) => !m.deleted && inRange(m.date))

  const minutesLogged = sessions.reduce((a, s) => a + s.minutes, 0)
  const dayTotals = planWeek ? planWeek.days.map((d) => sumBuckets(d.minutes)) : []
  const minutesPlanned = dayTotals.slice(0, throughDay).reduce((a, b) => a + b, 0)
  const weekPlanned = dayTotals.reduce((a, b) => a + b, 0)

  const effort = minutesPlanned > 0 ? Math.min(120, (100 * minutesLogged) / minutesPlanned) : null

  const plannedStageMoves =
    planWeek && weekPlanned > 0 ? planWeek.dueTopicIds.length * (minutesPlanned / weekPlanned) : 0
  const netStageMoves = Math.max(
    0,
    events.reduce((a, e) => a + (e.to - e.from), 0),
  )
  const coverage =
    plannedStageMoves > 0 ? Math.min(120, (100 * netStageMoves) / plannedStageMoves) : null

  const attempted = sessions.reduce((a, s) => a + (s.attempted > 0 ? s.attempted : 0), 0)
  const correct = sessions.reduce((a, s) => a + (s.attempted > 0 ? s.correct : 0), 0)
  const accuracy = attempted > 0 ? (correct / attempted) * 100 : null
  const percentiles = mocks.flatMap((m) =>
    m.kind === 'Full' && m.percentile != null ? [m.percentile] : [],
  )
  const avgPercentile =
    percentiles.length > 0 ? percentiles.reduce((a, b) => a + b, 0) / percentiles.length : null

  let results: number | null
  if (avgPercentile != null && accuracy != null) results = 0.5 * accuracy + 0.5 * avgPercentile
  else if (avgPercentile != null) results = avgPercentile
  else results = accuracy

  const base =
    phaseId === 3
      ? { effort: 0.3, coverage: 0.2, results: 0.5 }
      : { effort: 0.4, coverage: 0.3, results: 0.3 }
  const present = {
    effort: effort != null,
    coverage: coverage != null,
    results: results != null,
  }
  const total =
    (present.effort ? base.effort : 0) +
    (present.coverage ? base.coverage : 0) +
    (present.results ? base.results : 0)
  const weights =
    total > 0
      ? {
          effort: present.effort ? base.effort / total : 0,
          coverage: present.coverage ? base.coverage / total : 0,
          results: present.results ? base.results / total : 0,
        }
      : { effort: 0, coverage: 0, results: 0 }

  const score = round1(
    weights.effort * (effort ?? 0) +
      weights.coverage * (coverage ?? 0) +
      weights.results * (results ?? 0),
  )

  return {
    weekStart,
    throughDay,
    effort,
    coverage,
    results,
    weights,
    score,
    raw: {
      minutesLogged,
      minutesPlanned,
      netStageMoves,
      plannedStageMoves,
      attempted,
      correct,
      accuracy,
      mocks: mocks.length,
      avgPercentile,
    },
  }
}

/** Verdict thresholds use the 1-dp rounded difference (spec B9: >= +3 Ahead, <= -3 Behind). */
export function compareWeeks(
  current: ScoreBreakdown,
  previous: ScoreBreakdown | null,
): { verdict: Verdict; diff: number | null } {
  if (!previous) return { verdict: 'Baseline', diff: null }
  const diff = round1(current.score - previous.score)
  const verdict: Verdict = diff >= 3 ? 'Ahead' : diff <= -3 ? 'Behind' : 'Level'
  return { verdict, diff }
}

export interface WeeklyHistoryInput {
  planWeeks: PlanWeek[]
  sessions: Session[]
  stageEvents: StageEvent[]
  mocks: Mock[]
  phaseForWeek: (weekStart: LocalDate) => PhaseId
  today: LocalDate
}

/** Final (through Sunday) score of every completed week that has a plan week, ascending. */
export function weeklyHistory(
  input: WeeklyHistoryInput,
): { weekStart: LocalDate; score: ScoreBreakdown }[] {
  return input.planWeeks
    .filter((pw) => addDays(pw.weekStart, 6) < input.today)
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0))
    .map((pw) => ({
      weekStart: pw.weekStart,
      score: weekScore({
        planWeek: pw,
        weekStart: pw.weekStart,
        throughDay: 7,
        sessions: input.sessions,
        stageEvents: input.stageEvents,
        mocks: input.mocks,
        phaseId: input.phaseForWeek(pw.weekStart),
      }),
    }))
}
