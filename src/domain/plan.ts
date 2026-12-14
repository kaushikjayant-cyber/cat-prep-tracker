/** Plan generation and topic packing (spec B3, plan T6). Pure; imports only domain modules. */
import { addDays, daysBetween, dayOfWeek, maxDate, weekStart } from './dates'
import { nowIso } from './ids'
import { phaseForWeek } from './phases'
import { isMockDay, weekTemplate } from './templates'
import type {
  Id,
  IsoTime,
  LocalDate,
  PhaseId,
  PlanAssignment,
  PlanWeek,
  Section,
  Settings,
  Topic,
} from './types'
import { SECTIONS } from './types'

export interface PhaseOverflow {
  phaseId: PhaseId
  topicCount: number
  hours: number
}

export interface GeneratePlanInput {
  settings: Pick<
    Settings,
    'weekdayMinutes' | 'saturdayMinutes' | 'sundayMinutes' | 'examDate' | 'planStart' | 'phases'
  >
  topics: Topic[]
  fromWeek: LocalDate
  existingWeeks: PlanWeek[]
  now?: IsoTime
}

/** First Monday on or after `date`. */
function firstMondayOnOrAfter(date: LocalDate): LocalDate {
  const dow = dayOfWeek(date)
  return dow === 1 ? date : addDays(date, 8 - dow)
}

export function generatePlan(input: GeneratePlanInput): {
  weeks: PlanWeek[]
  overflow: PhaseOverflow[]
} {
  const { settings, topics, existingWeeks } = input
  const now = input.now ?? nowIso()
  const { phases } = settings

  const firstMonday = weekStart(settings.planStart)
  const lastMonday = weekStart(settings.examDate)
  const fromMonday = maxDate(weekStart(input.fromWeek), firstMonday)

  const remaining = new Map<Id, number>()
  const queues = new Map<Section, Topic[]>()
  for (const s of SECTIONS) queues.set(s, [])
  const sorted = topics
    .filter((t) => !t.deleted && !t.hidden && t.packed)
    .sort((a, b) => a.order - b.order)
  for (const t of sorted) {
    const mins = Math.max(0, Math.round(t.estimateHours * 60))
    if (mins === 0) continue
    remaining.set(t.id, mins)
    queues.get(t.section)!.push(t)
  }
  const full = new Map(remaining)
  const existingByStart = new Map(existingWeeks.map((w) => [w.weekStart, w]))

  const weeks: PlanWeek[] = []
  const overflow: PhaseOverflow[] = []

  for (let monday = firstMonday; monday <= lastMonday; monday = addDays(monday, 7)) {
    const phase = phaseForWeek(phases, monday)

    if (monday < fromMonday) {
      // Not regenerated: only deduct what earlier weeks already scheduled.
      for (const a of existingByStart.get(monday)?.assignments ?? []) {
        const r = remaining.get(a.topicId)
        if (r !== undefined) remaining.set(a.topicId, Math.max(0, r - a.minutes))
      }
    } else {
      const weekIndexInPhase = Math.max(
        0,
        Math.round(daysBetween(firstMondayOnOrAfter(phase.from), monday) / 7),
      )
      const template = weekTemplate({
        phaseId: phase.id,
        weekdayMinutes: settings.weekdayMinutes,
        saturdayMinutes: settings.saturdayMinutes,
        sundayMinutes: settings.sundayMinutes,
        weekIndexInPhase,
      })
      const days = template.map((d, i) => ({
        date: addDays(monday, i),
        minutes: { ...d.minutes },
        label: d.label,
      }))
      const mockDays = template.flatMap((d, i) => (isMockDay(d) ? [addDays(monday, i)] : []))

      const assignments: PlanAssignment[] = []
      const dueTopicIds: Id[] = []
      for (const section of SECTIONS) {
        let cap = template.reduce((sum, d) => sum + (d.label === '' ? d.minutes[section] : 0), 0)
        if (cap <= 0) continue
        for (const t of queues.get(section)!) {
          if (cap <= 0) break
          const rem = remaining.get(t.id) ?? 0
          if (rem <= 0) continue
          // A topic that is not yet started is skipped when it is already at the phase's target.
          if (rem === full.get(t.id) && t.stage >= phase.targetStage) continue
          const take = Math.min(rem, cap)
          cap -= take
          remaining.set(t.id, rem - take)
          assignments.push({ topicId: t.id, section, minutes: take })
          if (rem - take === 0) dueTopicIds.push(t.id)
        }
      }
      weeks.push({
        weekStart: monday,
        phaseId: phase.id,
        days,
        assignments,
        dueTopicIds,
        mockDays,
        updatedAt: now,
      })
    }

    const next = addDays(monday, 7)
    const isPhaseEnd = next > lastMonday || phaseForWeek(phases, next).id !== phase.id
    if (isPhaseEnd && monday >= fromMonday) {
      let count = 0
      let minutes = 0
      for (const q of queues.values()) {
        for (const t of q) {
          const rem = remaining.get(t.id) ?? 0
          if (rem > 0 && t.stage < phase.targetStage) {
            count++
            minutes += rem
          }
        }
      }
      if (count > 0) {
        overflow.push({ phaseId: phase.id, topicCount: count, hours: Math.round(minutes / 6) / 10 })
      }
    }
  }

  return { weeks, overflow }
}
