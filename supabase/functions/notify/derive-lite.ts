/**
 * Minimal copy of the glue in src/data/derive.ts (deriveState), reduced to what the notify
 * function needs. DUPLICATION NOTE: src/data/derive.ts cannot be imported here because that
 * folder pulls in Dexie; keep this file in step with it when score, streak or deadline
 * wiring changes. The engines themselves are shared from src/domain (single source of truth).
 *
 * The domain files use extensionless relative imports, hence "sloppy-imports" in deno.json.
 */
import { addDays, dayOfWeek, daysBetween, weekStart } from '../../../src/domain/dates.ts'
import { deadlineStatus } from '../../../src/domain/deadlines.ts'
import type { NotificationInput } from '../../../src/domain/notifications.ts'
import { phaseForWeek } from '../../../src/domain/phases.ts'
import { compareWeeks, weekScore } from '../../../src/domain/score.ts'
import { computeStreak } from '../../../src/domain/streak.ts'
import type {
  Deadline,
  LocalDate,
  Mock,
  PlanWeek,
  Session,
  Settings,
  StageEvent,
  Topic,
} from '../../../src/domain/types.ts'

export interface UserData {
  settings: Settings
  topics: Topic[]
  sessions: Session[]
  stageEvents: StageEvent[]
  mocks: Mock[]
  deadlines: Deadline[]
  planWeeks: PlanWeek[]
}

export type DerivedForNotify = Pick<NotificationInput, 'today' | 'week' | 'deadlines'>

export function deriveForNotify(raw: UserData, today: LocalDate): DerivedForNotify {
  const { settings, topics, sessions, stageEvents, mocks, planWeeks } = raw
  const ws = weekStart(today)
  const dow = dayOfWeek(today)
  const prevWs = addDays(ws, -7)
  const phaseId = (w: LocalDate) => phaseForWeek(settings.phases, w).id

  const score = (w: LocalDate) =>
    weekScore({
      planWeek: planWeeks.find((p) => p.weekStart === w),
      weekStart: w,
      throughDay: dow,
      sessions,
      stageEvents,
      mocks,
      phaseId: phaseId(w),
    })
  const thisWeek = score(ws)
  const lastWeek = prevWs >= weekStart(settings.planStart) ? score(prevWs) : null
  const comparison = compareWeeks(thisWeek, lastWeek)

  const dailyMinutes: Record<LocalDate, number> = {}
  for (const s of sessions) {
    if (!s.deleted) dailyMinutes[s.date] = (dailyMinutes[s.date] ?? 0) + s.minutes
  }
  const streak = computeStreak({
    dailyMinutes,
    thresholds: settings.streak,
    planStart: settings.planStart,
    today,
  })
  const thresholdMinutes =
    dow >= 6 ? settings.streak.weekendMinutes : settings.streak.weekdayMinutes

  const deadlines = raw.deadlines
    .filter((d) => !d.deleted)
    .map((d) => ({
      id: d.id,
      title: d.title,
      ...deadlineStatus({
        deadline: d,
        topics,
        plan: planWeeks,
        today,
        // Overflow lives in the client's meta table and is not synced; it only refines `detail`.
        overflow: [],
        phases: settings.phases,
      }),
    }))
    .map(({ id, title, daysLeft, status, detail }) => ({ id, title, daysLeft, status, detail }))

  return {
    today: {
      minutes: dailyMinutes[today] ?? 0,
      thresholdMinutes,
      streakCurrent: streak.current,
      qualifiesToday: streak.qualifiesToday,
    },
    week: {
      thisScore: thisWeek.score,
      lastScore: lastWeek ? lastWeek.score : null,
      verdict: comparison.verdict,
      diff: comparison.diff,
      topicsThisWeek: thisWeek.raw.netStageMoves,
      topicsLastWeek: lastWeek ? lastWeek.raw.netStageMoves : null,
      weekNumber: Math.floor(daysBetween(weekStart(settings.planStart), ws) / 7) + 1,
    },
    deadlines,
  }
}
