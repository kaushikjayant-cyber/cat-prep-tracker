/** Default phase table and phase lookup (spec B3). */
import { addDays, maxDate, weekStart } from './dates'
import type { LocalDate, Phase } from './types'

/**
 * Phase 1 Foundation: planStart .. 30 Apr; Phase 2 Practice: 1 May .. 31 Aug;
 * Phase 3 Mock: 1 Sep .. exam − 1 day (all in the exam's year). A phase that ends
 * before planStart is dropped and the next phase starts at planStart.
 */
export function defaultPhases(planStart: LocalDate, examDate: LocalDate): Phase[] {
  const y = examDate.slice(0, 4)
  const all: Phase[] = [
    { id: 1, name: 'Foundation', from: planStart, to: `${y}-04-30`, targetStage: 2 },
    { id: 2, name: 'Practice', from: `${y}-05-01`, to: `${y}-08-31`, targetStage: 3 },
    { id: 3, name: 'Mock', from: `${y}-09-01`, to: addDays(examDate, -1), targetStage: 4 },
  ]
  const kept = all.filter((p, i) => i === all.length - 1 || p.to >= planStart)
  const first = kept[0]!
  kept[0] = { ...first, from: maxDate(first.from, planStart) }
  // If planStart is past the last phase's end, keep it non-inverted.
  const last = kept[kept.length - 1]!
  if (last.to < last.from) kept[kept.length - 1] = { ...last, to: last.from }
  return kept
}

/** Phase containing `date`; clamps to the first/last phase outside the range. */
export function phaseForDate(phases: Phase[], date: LocalDate): Phase {
  if (phases.length === 0) throw new Error('No phases')
  const hit = phases.find((p) => p.from <= date && date <= p.to)
  if (hit) return hit
  const first = phases[0]!
  const last = phases[phases.length - 1]!
  if (date < first.from) return first
  if (date > last.to) return last
  // In a gap between phases: the next phase that starts after `date`.
  return phases.find((p) => p.from > date) ?? last
}

/** A week belongs to the phase containing its Monday. */
export function phaseForWeek(phases: Phase[], weekStartDate: LocalDate): Phase {
  return phaseForDate(phases, weekStart(weekStartDate))
}
