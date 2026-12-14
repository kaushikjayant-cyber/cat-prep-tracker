/** Today-screen banners (spec B11, C10). Pure; every text states a number. */
import { BEST_LABELS, type BrokenBest } from './bests'
import type { DeadlineStatus } from './deadlines'
import type { StreakResult } from './streak'
import type { Banner, Verdict } from './types'

export const MAX_BANNERS = 3
export const BACKUP_REMINDER_DAYS = 7

export interface BannerState {
  deadlines: { title: string; status: DeadlineStatus; daysLeft: number; detail: string }[]
  streak: StreakResult
  brokenBests: BrokenBest[]
  reflowText: string | null
  /** null = never backed up. */
  daysSinceBackup: number | null
  comparison: { verdict: Verdict; diff: number | null } | null
}

const round1 = (n: number) => Math.round(n * 10) / 10
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function pickBanners(state: BannerState): Banner[] {
  const out: Banner[] = []

  // 1. Deadlines: At risk, or due within 7 days and not done.
  const urgent = state.deadlines
    .filter(
      (d) =>
        d.status === 'At risk' || (d.status === 'On track' && d.daysLeft >= 0 && d.daysLeft <= 7),
    )
    .sort((a, b) =>
      a.status === b.status ? a.daysLeft - b.daysLeft : a.status === 'At risk' ? -1 : 1,
    )[0]
  if (urgent) {
    out.push({
      kind: 'deadline',
      tone: 'warn',
      text:
        urgent.status === 'At risk'
          ? `${urgent.title} is at risk: ${urgent.detail} (${plural(urgent.daysLeft, 'day')} left)`
          : `${urgent.title} is in ${plural(urgent.daysLeft, 'day')}: ${urgent.detail}`,
    })
  }

  // 2. Streak at risk today.
  const st = state.streak
  if (st.current > 0 && !st.qualifiesToday && st.minutesToKeep > 0) {
    out.push({
      kind: 'streak',
      tone: 'warn',
      text: `${st.minutesToKeep} min more keeps your ${st.current}-day streak`,
    })
  }

  // 3. Personal bests.
  if (state.brokenBests.length > 0) {
    const b = state.brokenBests[0]!
    const label = BEST_LABELS[b.key]
    const v = round1(b.value)
    out.push({
      kind: 'best',
      tone: 'good',
      text:
        b.old === null
          ? `First ${label} on record: ${v}`
          : `New best ${label}: ${v} (was ${round1(b.old)})`,
    })
  }

  // 4. Re-plan summary.
  if (state.reflowText && /\d/.test(state.reflowText) && !/^No topics/.test(state.reflowText)) {
    out.push({ kind: 'reflow', tone: 'info', text: state.reflowText })
  }

  // 5. Backup reminder (Phase 1).
  if (state.daysSinceBackup === null || state.daysSinceBackup > BACKUP_REMINDER_DAYS) {
    out.push({
      kind: 'backup',
      tone: 'info',
      text:
        state.daysSinceBackup === null
          ? 'No backup yet. Export one from Settings, it takes 5 seconds'
          : `Last backup was ${plural(state.daysSinceBackup, 'day')} ago. Export a fresh one`,
    })
  }

  // 6. Verdict vs last week (no banner for the baseline week).
  const c = state.comparison
  if (c && c.diff !== null && c.verdict !== 'Baseline') {
    const d = Math.abs(round1(c.diff))
    out.push({
      kind: 'verdict',
      tone: c.verdict === 'Ahead' ? 'good' : c.verdict === 'Behind' ? 'warn' : 'info',
      text:
        c.verdict === 'Ahead'
          ? `${d} points ahead of last week at this point`
          : c.verdict === 'Behind'
            ? `${d} points behind last week at this point`
            : `Level with last week (${c.diff >= 0 ? '+' : '-'}${d} points)`,
    })
  }

  return out.slice(0, MAX_BANNERS)
}
