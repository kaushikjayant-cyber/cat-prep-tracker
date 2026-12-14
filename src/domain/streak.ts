/**
 * Streak computation (spec B8). Pure: recomputed from scratch on every call, so
 * editing history just means calling it again with new data.
 */
import { addDays, dayOfWeek, eachDay, weekStart } from './dates'
import type { LocalDate, StreakThresholds } from './types'

export interface StreakInput {
  dailyMinutes: Record<LocalDate, number>
  thresholds: StreakThresholds
  planStart: LocalDate
  today: LocalDate
}

export interface StreakResult {
  current: number
  longest: number
  tokenUsedThisWeek: boolean
  tokenAvailable: boolean
  qualifiesToday: boolean
  minutesToKeep: number
}

function thresholdFor(date: LocalDate, t: StreakThresholds): number {
  return dayOfWeek(date) >= 6 ? t.weekendMinutes : t.weekdayMinutes
}

export function computeStreak(input: StreakInput): StreakResult {
  const { dailyMinutes, thresholds, planStart, today } = input
  const minutesOn = (d: LocalDate): number => dailyMinutes[d] ?? 0

  if (today < planStart) {
    return {
      current: 0,
      longest: 0,
      tokenUsedThisWeek: false,
      tokenAvailable: true,
      qualifiesToday: false,
      minutesToKeep: thresholdFor(today, thresholds),
    }
  }

  let streak = 0
  let longest = 0
  let tokenWeek: LocalDate = ''
  let tokenUsed = false

  const yesterday = addDays(today, -1)
  for (const day of eachDay(weekStart(planStart), yesterday)) {
    if (day < planStart) continue
    const wk = weekStart(day)
    if (wk !== tokenWeek) {
      tokenWeek = wk
      tokenUsed = false
    }
    if (minutesOn(day) >= thresholdFor(day, thresholds)) {
      streak += 1
      if (streak > longest) longest = streak
    } else if (!tokenUsed) {
      tokenUsed = true
    } else {
      streak = 0
    }
  }

  const tokenUsedThisWeek = tokenWeek === weekStart(today) && tokenUsed
  const todayMinutes = minutesOn(today)
  const need = thresholdFor(today, thresholds)
  const qualifiesToday = todayMinutes >= need
  const current = qualifiesToday ? streak + 1 : streak
  if (current > longest) longest = current

  return {
    current,
    longest,
    tokenUsedThisWeek,
    tokenAvailable: !tokenUsedThisWeek,
    qualifiesToday,
    minutesToKeep: qualifiesToday ? 0 : Math.max(0, need - todayMinutes),
  }
}
