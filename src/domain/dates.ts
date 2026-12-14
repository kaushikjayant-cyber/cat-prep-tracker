/**
 * Local-calendar date helpers. No third-party imports (plan review amendment 1):
 * this module is shared with the Phase 2 Deno edge function.
 *
 * All arithmetic is done on UTC-midnight Date objects built from the `YYYY-MM-DD`
 * parts, so daylight-saving changes in the device time zone can never shift a day.
 */
import type { LocalDate, Weekday } from './types'

const DAY_MS = 86_400_000
const RE = /^(\d{4})-(\d{2})-(\d{2})$/

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** The device-local calendar day of a moment. */
export function toLocalDate(d: Date = new Date()): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function isLocalDate(s: string): boolean {
  const m = RE.exec(s)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

function toUtc(date: LocalDate): number {
  const m = RE.exec(date)
  if (!m) throw new Error(`Invalid local date: ${date}`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function fromUtc(ms: number): LocalDate {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromUtc(toUtc(date) + days * DAY_MS)
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS)
}

/** 1 = Monday … 7 = Sunday. */
export function dayOfWeek(date: LocalDate): Weekday {
  const js = new Date(toUtc(date)).getUTCDay() // 0 = Sunday
  return (js === 0 ? 7 : js) as Weekday
}

export function isWeekend(date: LocalDate): boolean {
  return dayOfWeek(date) >= 6
}

/** The Monday that starts the week containing `date`. */
export function weekStart(date: LocalDate): LocalDate {
  return addDays(date, 1 - dayOfWeek(date))
}

/** Inclusive list of days from `from` to `to`. Empty when `to` is before `from`. */
export function eachDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** The 7 days of the week starting at `monday`. */
export function weekDays(monday: LocalDate): LocalDate[] {
  return eachDay(monday, addDays(monday, 6))
}

/** Mondays from the week of `from` through the week of `to`, inclusive. */
export function weekStartsBetween(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = []
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) out.push(w)
  return out
}

export function isFuture(date: LocalDate, today: LocalDate): boolean {
  return date > today
}

/** Lexicographic compare works for `YYYY-MM-DD`; helpers for readability. */
export const minDate = (a: LocalDate, b: LocalDate): LocalDate => (a < b ? a : b)
export const maxDate = (a: LocalDate, b: LocalDate): LocalDate => (a > b ? a : b)
