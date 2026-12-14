/**
 * Pure integration of the domain engines for the screens. Takes raw rows, returns everything
 * the UI displays. No storage or React in here, so it is easy to test.
 */
import { addDays, dayOfWeek, daysBetween, toLocalDate, weekStart } from '../domain/dates'
import { pickBanners } from '../domain/banners'
import { newBests, personalBests, type PersonalBests } from '../domain/bests'
import { deadlineStatus, type DeadlineStatusResult } from '../domain/deadlines'
import { phaseForWeek } from '../domain/phases'
import type { PhaseOverflow } from '../domain/plan'
import { compareWeeks, weekScore, weeklyHistory } from '../domain/score'
import { computeStreak, type StreakResult } from '../domain/streak'
import type {
  Banner,
  Deadline,
  LocalDate,
  Mock,
  PlanDay,
  PlanWeek,
  ScoreBreakdown,
  Session,
  Settings,
  StageEvent,
  Topic,
  Verdict,
} from '../domain/types'

export interface RawState {
  settings: Settings
  topics: Topic[]
  sessions: Session[]
  stageEvents: StageEvent[]
  mocks: Mock[]
  deadlines: Deadline[]
  planWeeks: PlanWeek[]
  overflow: PhaseOverflow[]
  reflowText: string | null
  lastBackupAt: string | null
  today: LocalDate
}

export interface DerivedState {
  today: LocalDate
  weekStart: LocalDate
  daysToExam: number
  thisWeek: ScoreBreakdown
  lastWeek: ScoreBreakdown | null
  comparison: { verdict: Verdict; diff: number | null }
  streak: StreakResult
  history: { weekStart: LocalDate; score: ScoreBreakdown }[]
  bests: PersonalBests
  deadlines: (Deadline & DeadlineStatusResult)[]
  todayPlan: PlanDay | undefined
  todayTopics: { topicId: string; name: string; section: string; minutes: number }[]
  todayMinutes: number
  banners: Banner[]
  daysSinceBackup: number | null
}

export function deriveState(raw: RawState): DerivedState {
  const { settings, topics, sessions, stageEvents, mocks, planWeeks, today } = raw
  const ws = weekStart(today)
  const dow = dayOfWeek(today)
  const prevWs = addDays(ws, -7)
  const phaseId = (w: LocalDate) => phaseForWeek(settings.phases, w).id
  const live = sessions.filter((s) => !s.deleted)

  const score = (w: LocalDate, through: typeof dow) =>
    weekScore({
      planWeek: planWeeks.find((p) => p.weekStart === w),
      weekStart: w,
      throughDay: through,
      sessions,
      stageEvents,
      mocks,
      phaseId: phaseId(w),
    })

  const thisWeek = score(ws, dow)
  const lastWeek = prevWs >= weekStart(settings.planStart) ? score(prevWs, dow) : null
  const comparison = compareWeeks(thisWeek, lastWeek)

  const dailyMinutes: Record<LocalDate, number> = {}
  for (const s of live) dailyMinutes[s.date] = (dailyMinutes[s.date] ?? 0) + s.minutes
  const streak = computeStreak({
    dailyMinutes,
    thresholds: settings.streak,
    planStart: settings.planStart,
    today,
  })

  const history = weeklyHistory({
    planWeeks,
    sessions,
    stageEvents,
    mocks,
    phaseForWeek: phaseId,
    today,
  })
  const bestsInput = (h: typeof history) => ({
    history: h,
    sessions,
    mocks,
    longestStreak: streak.longest,
  })
  const bests = personalBests(bestsInput(history))
  const brokenBests =
    history.length > 0 ? newBests(personalBests(bestsInput(history.slice(0, -1))), bests) : []

  const deadlines = raw.deadlines
    .filter((d) => !d.deleted)
    .map((d) => ({
      ...d,
      ...deadlineStatus({
        deadline: d,
        topics,
        plan: planWeeks,
        today,
        overflow: raw.overflow,
        phases: settings.phases,
      }),
    }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const planWeek = planWeeks.find((p) => p.weekStart === ws)
  const todayPlan = planWeek?.days.find((d) => d.date === today)
  const nameOf = new Map(topics.map((t) => [t.id, t.name]))
  const todayTopics = (planWeek?.assignments ?? []).map((a) => ({
    topicId: a.topicId,
    name: nameOf.get(a.topicId) ?? 'Topic',
    section: a.section,
    minutes: a.minutes,
  }))

  const daysSinceBackup = raw.lastBackupAt
    ? Math.max(0, daysBetween(toLocalDate(new Date(raw.lastBackupAt)), today))
    : null

  const banners = pickBanners({
    deadlines: deadlines.map((d) => ({
      title: d.title,
      status: d.status,
      daysLeft: d.daysLeft,
      detail: d.detail,
    })),
    streak,
    brokenBests,
    reflowText: raw.reflowText,
    daysSinceBackup,
    comparison,
  })

  return {
    today,
    weekStart: ws,
    daysToExam: daysBetween(today, settings.examDate),
    thisWeek,
    lastWeek,
    comparison,
    streak,
    history,
    bests,
    deadlines,
    todayPlan,
    todayTopics,
    todayMinutes: dailyMinutes[today] ?? 0,
    banners,
    daysSinceBackup,
  }
}
