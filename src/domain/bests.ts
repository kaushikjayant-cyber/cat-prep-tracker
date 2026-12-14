/** Personal bests (spec B10, plan T11). Pure. */
import { weekStart } from './dates'
import type { LocalDate, Mock, ScoreBreakdown, Section, Session } from './types'

export interface Best {
  value: number
  /** Day the record was set (week start for weekly records); null when unknown. */
  date: LocalDate | null
}

export interface PersonalBests {
  highestWeeklyScore: Best | null
  mostMinutesInWeek: Best | null
  mostStageMovesInWeek: Best | null
  longestStreak: Best | null
  bestPercentile: Best | null
  bestSectionAccuracy: (Best & { section: Section }) | null
}

export type BestKey = keyof PersonalBests

export const BEST_LABELS: Record<BestKey, string> = {
  highestWeeklyScore: 'weekly score',
  mostMinutesInWeek: 'minutes in a week',
  mostStageMovesInWeek: 'topics moved in a week',
  longestStreak: 'day streak',
  bestPercentile: 'mock percentile',
  bestSectionAccuracy: 'section accuracy %',
}

/** A week needs at least this many attempted questions to set a section-accuracy record. */
export const MIN_ATTEMPTS_FOR_ACCURACY_BEST = 30

export interface PersonalBestsInput {
  /** Completed weeks scored through day 7 (from weeklyHistory), plus optionally the current week. */
  history: { weekStart: LocalDate; score: ScoreBreakdown }[]
  sessions: Session[]
  mocks: Mock[]
  longestStreak: number
  longestStreakDate?: LocalDate | null
}

const better = (cur: Best | null, value: number, date: LocalDate | null): Best | null =>
  value > 0 && (cur === null || value > cur.value) ? { value, date } : cur

export function personalBests(input: PersonalBestsInput): PersonalBests {
  let highestWeeklyScore: Best | null = null
  let mostMinutesInWeek: Best | null = null
  let mostStageMovesInWeek: Best | null = null
  for (const h of [...input.history].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    highestWeeklyScore = better(highestWeeklyScore, h.score.score, h.weekStart)
    mostMinutesInWeek = better(mostMinutesInWeek, h.score.raw.minutesLogged, h.weekStart)
    mostStageMovesInWeek = better(mostStageMovesInWeek, h.score.raw.netStageMoves, h.weekStart)
  }

  let bestPercentile: Best | null = null
  for (const m of [...input.mocks].sort((a, b) => a.date.localeCompare(b.date))) {
    if (m.deleted || m.kind !== 'Full' || m.percentile === null) continue
    bestPercentile = better(bestPercentile, m.percentile, m.date)
  }

  const perWeekSection = new Map<
    string,
    { week: LocalDate; section: Section; att: number; cor: number }
  >()
  for (const s of input.sessions) {
    if (s.deleted || s.attempted <= 0) continue
    const wk = weekStart(s.date)
    const key = `${wk}|${s.section}`
    const row = perWeekSection.get(key) ?? { week: wk, section: s.section, att: 0, cor: 0 }
    row.att += s.attempted
    row.cor += s.correct
    perWeekSection.set(key, row)
  }
  let bestSectionAccuracy: (Best & { section: Section }) | null = null
  for (const r of [...perWeekSection.values()].sort((a, b) => a.week.localeCompare(b.week))) {
    if (r.att < MIN_ATTEMPTS_FOR_ACCURACY_BEST) continue
    const acc = (100 * r.cor) / r.att
    if (bestSectionAccuracy === null || acc > bestSectionAccuracy.value) {
      bestSectionAccuracy = { value: acc, date: r.week, section: r.section }
    }
  }

  const longestStreak =
    input.longestStreak > 0
      ? { value: input.longestStreak, date: input.longestStreakDate ?? null }
      : null

  return {
    highestWeeklyScore,
    mostMinutesInWeek,
    mostStageMovesInWeek,
    longestStreak,
    bestPercentile,
    bestSectionAccuracy,
  }
}

export interface BrokenBest {
  key: BestKey
  /** null when there was no previous record. */
  old: number | null
  value: number
}

/** Records in `next` that beat `prev` (a first-ever record counts as broken). */
export function newBests(prev: PersonalBests, next: PersonalBests): BrokenBest[] {
  const out: BrokenBest[] = []
  for (const key of Object.keys(BEST_LABELS) as BestKey[]) {
    const n = next[key]
    if (!n) continue
    const p = prev[key]
    if (!p || n.value > p.value) out.push({ key, old: p ? p.value : null, value: n.value })
  }
  return out
}
