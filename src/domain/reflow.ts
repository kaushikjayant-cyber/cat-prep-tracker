/** Re-flow when behind (spec B4, plan T7). Pure; imports only domain modules. */
import { weekStart } from './dates'
import { generatePlan } from './plan'
import type { GeneratePlanInput, PhaseOverflow } from './plan'
import { phaseForWeek } from './phases'
import type { Id, IsoTime, LocalDate, PhaseId, PlanWeek, Session, Topic } from './types'

export interface ReflowSummary {
  movedTopicCount: number
  weeksAffected: number
  text: string
}

export interface ReflowInput {
  settings: GeneratePlanInput['settings']
  topics: Topic[]
  sessions: Session[]
  /**
   * The full stored plan. Weeks before the current week decide which topics are
   * carried; weeks from the current week on are ignored (they are regenerated).
   */
  existingWeeks: PlanWeek[]
  today: LocalDate
  now?: IsoTime
}

export interface ReflowResult {
  weeks: PlanWeek[]
  summary: ReflowSummary
  overflow: PhaseOverflow[]
  atRiskPhases: PhaseId[]
}

const MIN_REMAINING = 30
/** Carried topics sort below every syllabus order. */
const CARRY_OFFSET = 1_000_000_000

function summaryText(moved: number, weeks: number): string {
  if (moved === 0) return 'No topics to move; plan on track.'
  const noun = moved === 1 ? 'topic' : 'topics'
  if (weeks === 0) return `${moved} ${noun} could not be placed before the exam`
  if (weeks === 1) return `${moved} ${noun} moved into this week`
  if (weeks === 2) return `${moved} ${noun} moved into this week and next`
  return `${moved} ${noun} moved into this week and the next ${weeks - 1} weeks`
}

export function reflow(input: ReflowInput): ReflowResult {
  const { settings, topics, sessions, existingWeeks, today, now } = input
  const current = weekStart(today)

  const logged = new Map<Id, number>()
  for (const s of sessions) {
    if (s.deleted || s.topicId === null) continue
    logged.set(s.topicId, (logged.get(s.topicId) ?? 0) + s.minutes)
  }

  // Latest ended week's phase in which each topic was assigned.
  const assignedPhase = new Map<Id, PhaseId>()
  const ended = existingWeeks
    .filter((w) => w.weekStart < current)
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  for (const w of ended) for (const a of w.assignments) assignedPhase.set(a.topicId, w.phaseId)

  const currentTarget = phaseForWeek(settings.phases, current).targetStage
  const targetOf = (id: PhaseId) =>
    settings.phases.find((p) => p.id === id)?.targetStage ?? currentTarget

  const carriedIds = new Set<Id>()
  const adjusted: Topic[] = topics.map((t) => {
    if (t.deleted || t.hidden || !t.packed) return t
    const done = logged.get(t.id) ?? 0
    const full = Math.max(0, Math.round(t.estimateHours * 60))
    const phaseId = assignedPhase.get(t.id)
    if (phaseId !== undefined && t.stage < targetOf(phaseId)) {
      carriedIds.add(t.id)
      const remaining = Math.max(MIN_REMAINING, full - done)
      return { ...t, estimateHours: remaining / 60, order: t.order - CARRY_OFFSET }
    }
    let remaining = Math.max(0, full - done)
    if (done > 0 && t.stage < currentTarget && full > 0)
      remaining = Math.max(MIN_REMAINING, remaining)
    return { ...t, estimateHours: remaining / 60 }
  })

  // Remaining time is computed above, so past assignments must not be deducted again.
  const { weeks, overflow } = generatePlan({
    settings,
    topics: adjusted,
    fromWeek: current,
    existingWeeks: [],
    ...(now !== undefined ? { now } : {}),
  })

  const weeksAffected = weeks.filter((w) =>
    w.assignments.some((a) => carriedIds.has(a.topicId)),
  ).length
  const movedTopicCount = carriedIds.size
  return {
    weeks,
    summary: { movedTopicCount, weeksAffected, text: summaryText(movedTopicCount, weeksAffected) },
    overflow,
    atRiskPhases: overflow.map((o) => o.phaseId),
  }
}
