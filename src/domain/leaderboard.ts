/**
 * Leaderboard rules (pure): what a user shares, name validation, and ranking.
 * Mirrors the SQL checks in supabase/migrations/0004_leaderboard.sql.
 */
import type { LocalDate, Mock } from './types'

/** What is published for one user. Never contains an email or an account id. */
export interface LeaderboardEntry {
  weekStart: LocalDate
  weekScore: number
  overallScore: number
  weeksCounted: number
  mocksTaken: number
  bestMockScore: number | null
  latestMockScore: number | null
  bestMockPercentile: number | null
}

export interface BuildEntryInput {
  today: LocalDate
  /** Completed weeks (deriveState().history). Only `score.score` is read. */
  history: { weekStart: LocalDate; score: { score: number } }[]
  /** This week's score total so far. */
  thisWeekScore: number
  mocks: Mock[]
  /** Monday of the current week. */
  weekStart: LocalDate
}

const round1 = (n: number): number => Math.round(n * 10) / 10
const round2 = (n: number): number => Math.round(n * 100) / 100
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/**
 * Overall = mean of every completed week's score plus this week's score (1 dp).
 * With no completed weeks it is this week's score. Only live Full mocks dated up to today count.
 * Values are clamped to the database limits so a publish can never fail a CHECK.
 */
export function buildEntry(input: BuildEntryInput): LeaderboardEntry {
  const past = input.history.filter((h) => h.weekStart < input.weekStart).map((h) => h.score.score)
  const scores = [...past, input.thisWeekScore]
  const overall = scores.reduce((a, b) => a + b, 0) / scores.length

  const full = input.mocks
    .filter((m) => !m.deleted && m.kind === 'Full' && m.date <= input.today)
    .sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt.localeCompare(b.createdAt),
    )
  const mockScore = (n: number) => clamp(Math.round(n), -100, 300)
  const percentiles = full.flatMap((m) => (m.percentile != null ? [m.percentile] : []))

  return {
    weekStart: input.weekStart,
    weekScore: clamp(round1(input.thisWeekScore), 0, 100),
    overallScore: clamp(round1(overall), 0, 100),
    weeksCounted: Math.min(200, scores.length),
    mocksTaken: Math.min(1000, full.length),
    bestMockScore: full.length ? mockScore(Math.max(...full.map((m) => m.overallScore))) : null,
    latestMockScore: full.length ? mockScore(full[full.length - 1]!.overallScore) : null,
    bestMockPercentile: percentiles.length ? clamp(round2(Math.max(...percentiles)), 0, 100) : null,
  }
}

export const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$/

/**
 * Small, obvious blocklist, matched against the name with spaces/punctuation removed and common
 * digit look-alikes undone. Impersonation words first, then a few common slurs and profanity.
 * It is a light filter, not moderation; the owner removes rows in SQL.
 */
const BLOCKED = [
  'admin',
  'moderator',
  'support',
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'asshole',
  'nigger',
  'nigga',
  'faggot',
  'whore',
  'slut',
  'retard',
]

const LOOKALIKE: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
}

export function normaliseForFilter(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/[013457]/g, (c) => LOOKALIKE[c] ?? c)
}

/** Returns a plain-English error, or null when the name is acceptable. */
export function validateDisplayName(name: string): string | null {
  const n = name.trim()
  if (n.length < 3) return 'Use at least 3 characters'
  if (n.length > 20) return 'Use at most 20 characters'
  if (!NAME_PATTERN.test(n)) {
    return /^[A-Za-z0-9]/.test(n) && /[A-Za-z0-9]$/.test(n)
      ? 'Use only letters, numbers, spaces, dots, dashes and underscores'
      : 'Start and end with a letter or number'
  }
  const flat = normaliseForFilter(n)
  if (BLOCKED.some((w) => flat.includes(w))) return 'Please choose a different name'
  return null
}

/** One row of the public board (mirrors the leaderboard_public view). */
export interface LeaderboardRow {
  display_name: string
  week_start: LocalDate
  week_score: number
  overall_score: number
  weeks_counted: number
  mocks_taken: number
  best_mock_score: number | null
  latest_mock_score: number | null
  best_mock_percentile: number | null
  updated_at: string
  is_me: boolean
}

export type Ranked<T> = T & { rank: number }

/**
 * Highest first, competition ranking: equal values share a rank and the next rank skips
 * (1, 2, 2, 4). Rows whose value is null are left out. Ties are listed by name.
 */
export function rankBy(
  rows: LeaderboardRow[],
  key: 'week_score' | 'overall_score' | 'best_mock_score',
): Ranked<LeaderboardRow>[] {
  const withValue = rows.filter((r) => r[key] != null)
  const sorted = [...withValue].sort(
    (a, b) =>
      (b[key] as number) - (a[key] as number) ||
      a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()),
  )
  const out: Ranked<LeaderboardRow>[] = []
  sorted.forEach((r, i) => {
    const prev = out[i - 1]
    const rank = prev && prev[key] === r[key] ? prev.rank : i + 1
    out.push({ ...r, rank })
  })
  return out
}

/** Only people whose published week is the current one (older rows are stale). */
export const weeklyRows = (rows: LeaderboardRow[], weekStart: LocalDate): LeaderboardRow[] =>
  rows.filter((r) => r.week_start === weekStart)

export const rankWeekly = (rows: LeaderboardRow[], weekStart: LocalDate) =>
  rankBy(weeklyRows(rows, weekStart), 'week_score')
export const rankOverall = (rows: LeaderboardRow[]) => rankBy(rows, 'overall_score')
export const rankMocks = (rows: LeaderboardRow[]) => rankBy(rows, 'best_mock_score')
