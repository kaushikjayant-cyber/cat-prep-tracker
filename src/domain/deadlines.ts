/**
 * Deadline status (spec B7, plan T10). Pure: no storage, no clock.
 */
import { daysBetween } from './dates'
import type { PhaseOverflow } from './plan'
import type { Deadline, LocalDate, Phase, PlanWeek, Section, Stage, Topic } from './types'

export type DeadlineStatus = 'Done' | 'On track' | 'At risk' | 'Missed'

export interface DeadlineStatusInput {
  deadline: Deadline
  topics: Topic[]
  plan: PlanWeek[]
  today: LocalDate
  overflow: PhaseOverflow[]
  phases: Phase[]
}

export interface DeadlineStatusResult {
  status: DeadlineStatus
  detail: string
  daysLeft: number
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

function linkedTopics(deadline: Deadline, topics: Topic[], plan: PlanWeek[]): Topic[] {
  const live = topics.filter((t) => !t.deleted && !t.hidden)
  if (deadline.kind === 'exam') return []
  if (deadline.kind === 'phase') {
    if (deadline.phaseId === null) return []
    const ids = new Set<string>()
    for (const w of plan) {
      if (w.phaseId !== deadline.phaseId) continue
      for (const a of w.assignments) ids.add(a.topicId)
    }
    return live.filter((t) => t.packed && ids.has(t.id))
  }
  const wanted = new Set(deadline.linkedTopicIds)
  return live.filter((t) => wanted.has(t.id))
}

function plannedMinutes(
  plan: PlanWeek[],
  sections: Set<Section>,
  from: LocalDate,
  to: LocalDate,
): number {
  let total = 0
  for (const w of plan) {
    for (const d of w.days) {
      if (d.date < from || d.date > to) continue
      for (const s of sections) total += d.minutes[s]
    }
  }
  return total
}

export function deadlineStatus(input: DeadlineStatusInput): DeadlineStatusResult {
  const { deadline, topics, plan, today, overflow, phases } = input
  const daysLeft = daysBetween(today, deadline.date)

  const target: Stage | null =
    deadline.kind === 'phase'
      ? (phases.find((p) => p.id === deadline.phaseId)?.targetStage ?? null)
      : deadline.kind === 'custom'
        ? deadline.targetStage
        : null

  const linked = linkedTopics(deadline, topics, plan)
  const remaining = target === null ? [] : linked.filter((t) => t.stage < target)

  const done =
    deadline.kind !== 'exam' && target !== null && linked.length > 0 && remaining.length === 0
  if (done) {
    return { status: 'Done', detail: `All ${plural(linked.length, 'topic')} at target`, daysLeft }
  }

  if (deadline.date < today) {
    return {
      status: 'Missed',
      detail: `Missed ${plural(-daysLeft, 'day')} ago, ${plural(remaining.length, 'topic')} left`,
      daysLeft,
    }
  }

  if (deadline.kind === 'phase') {
    const o = overflow.find((x) => x.phaseId === deadline.phaseId)
    if (o) {
      return {
        status: 'At risk',
        detail: `${o.topicCount} topics / ${o.hours.toFixed(1)} hours over capacity`,
        daysLeft,
      }
    }
  }

  if (deadline.kind === 'custom' && remaining.length > 0) {
    const hoursLeft = remaining.reduce((sum, t) => sum + t.estimateHours, 0)
    const sections = new Set<Section>(remaining.map((t) => t.section))
    const plannedMin = plannedMinutes(plan, sections, today, deadline.date)
    if (hoursLeft * 60 > plannedMin) {
      return {
        status: 'At risk',
        detail: `${hoursLeft.toFixed(1)} h of work left, ${(plannedMin / 60).toFixed(1)} h planned`,
        daysLeft,
      }
    }
  }

  const when = daysLeft === 0 ? 'due today' : `${plural(daysLeft, 'day')} to go`
  const detail =
    deadline.kind === 'exam' ? when : `${plural(remaining.length, 'topic')} left, ${when}`
  return { status: 'On track', detail, daysLeft }
}
