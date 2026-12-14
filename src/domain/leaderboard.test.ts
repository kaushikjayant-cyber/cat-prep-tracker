import { describe, expect, it } from 'vitest'
import {
  buildEntry,
  rankBy,
  rankMocks,
  rankOverall,
  rankWeekly,
  validateDisplayName,
  type LeaderboardRow,
} from './leaderboard'
import type { Mock } from './types'

const mock = (over: Partial<Mock>): Mock => ({
  id: Math.random().toString(),
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  deleted: false,
  date: '2026-12-01',
  name: 'M',
  kind: 'Full',
  sections: [],
  overallScore: 100,
  percentile: null,
  note: '',
  ...over,
})
const h = (weekStart: string, score: number) => ({ weekStart, score: { score } })
const base = {
  today: '2026-12-16',
  weekStart: '2026-12-14',
  thisWeekScore: 80,
  mocks: [] as Mock[],
}

describe('buildEntry', () => {
  it('uses the current week alone when there are no completed weeks', () => {
    const e = buildEntry({ ...base, history: [] })
    expect(e).toMatchObject({ weekScore: 80, overallScore: 80, weeksCounted: 1, mocksTaken: 0 })
    expect(e.bestMockScore).toBeNull()
    expect(e.latestMockScore).toBeNull()
    expect(e.bestMockPercentile).toBeNull()
    expect(e.weekStart).toBe('2026-12-14')
  })

  it('averages completed weeks and this week, rounded to 1 dp', () => {
    const e = buildEntry({
      ...base,
      thisWeekScore: 70,
      history: [h('2026-11-30', 60.3), h('2026-12-07', 75.4)],
    })
    expect(e.overallScore).toBe(68.6) // (60.3 + 75.4 + 70) / 3 = 68.5666
    expect(e.weeksCounted).toBe(3)
  })

  it('does not double count a history row for the current week', () => {
    const e = buildEntry({ ...base, history: [h('2026-12-14', 10), h('2026-12-07', 60)] })
    expect(e.weeksCounted).toBe(2)
    expect(e.overallScore).toBe(70)
  })

  it('counts Full mocks only, ignoring sectional, deleted and future ones', () => {
    const e = buildEntry({
      ...base,
      history: [],
      mocks: [
        mock({ date: '2026-12-01', overallScore: 90, percentile: 85.5 }),
        mock({ date: '2026-12-10', overallScore: 70, percentile: 92.456 }),
        mock({ kind: 'Sectional', overallScore: 200, percentile: 99 }),
        mock({ deleted: true, overallScore: 250, percentile: 99.9 }),
        mock({ date: '2027-01-01', overallScore: 280 }),
      ],
    })
    expect(e.mocksTaken).toBe(2)
    expect(e.bestMockScore).toBe(90)
    expect(e.latestMockScore).toBe(70)
    expect(e.bestMockPercentile).toBe(92.46)
  })

  it('keeps a null percentile when no Full mock has one', () => {
    const e = buildEntry({ ...base, history: [], mocks: [mock({ overallScore: 50 })] })
    expect(e.bestMockPercentile).toBeNull()
    expect(e.mocksTaken).toBe(1)
  })

  it('clamps to the database limits', () => {
    const e = buildEntry({
      ...base,
      thisWeekScore: 130,
      history: [],
      mocks: [mock({ overallScore: 999.4 }), mock({ overallScore: -500, date: '2026-12-02' })],
    })
    expect(e.weekScore).toBe(100)
    expect(e.overallScore).toBe(100)
    expect(e.bestMockScore).toBe(300)
    expect(e.latestMockScore).toBe(-100)
  })
})

describe('validateDisplayName', () => {
  it.each(['Asha', 'a b', 'Priya_K.99', 'Rohan-2027', 'abc', 'x'.repeat(20)])('accepts %j', (n) =>
    expect(validateDisplayName(n)).toBeNull(),
  )
  it('trims before checking', () => expect(validateDisplayName('  Asha  ')).toBeNull())
  it.each([
    ['ab', /at least 3/],
    ['  ab  ', /at least 3/],
    ['x'.repeat(21), /at most 20/],
    ['_abc', /Start and end/],
    ['abc-', /Start and end/],
    ['ab<c>d', /only letters/],
    ['name@mail.com', /only letters/],
    ['नमस्ते', /Start and end|only letters/],
  ])('rejects %j', (n, msg) => expect(validateDisplayName(n)).toMatch(msg))
  it.each(['Admin', 'The Moderator', 'support_team', 'adm1n', 'SHIT-head', 'f.u.c.k'])(
    'blocks %j',
    (n) => expect(validateDisplayName(n)).toBe('Please choose a different name'),
  )
})

const row = (name: string, over: Partial<LeaderboardRow> = {}): LeaderboardRow => ({
  display_name: name,
  week_start: '2026-12-14',
  week_score: 50,
  overall_score: 50,
  weeks_counted: 3,
  mocks_taken: 0,
  best_mock_score: null,
  latest_mock_score: null,
  best_mock_percentile: null,
  updated_at: '2026-12-15T00:00:00Z',
  is_me: false,
  ...over,
})

describe('ranking', () => {
  it('uses competition ranking (1, 2, 2, 4)', () => {
    const r = rankBy(
      [
        row('d', { overall_score: 40 }),
        row('b', { overall_score: 80 }),
        row('c', { overall_score: 80 }),
        row('a', { overall_score: 90 }),
      ],
      'overall_score',
    )
    expect(r.map((x) => [x.display_name, x.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
      ['d', 4],
    ])
  })

  it('handles empty input', () => expect(rankOverall([])).toEqual([]))

  it('weekly ranking drops rows from other weeks', () => {
    const r = rankWeekly(
      [
        row('now', { week_score: 60 }),
        row('stale', { week_score: 99, week_start: '2026-12-07' }),
        row('future', { week_score: 98, week_start: '2026-12-21' }),
      ],
      '2026-12-14',
    )
    expect(r.map((x) => x.display_name)).toEqual(['now'])
  })

  it('overall ranking keeps stale-week rows', () => {
    const r = rankOverall([
      row('a', { week_start: '2026-11-01', overall_score: 70 }),
      row('b', { overall_score: 60 }),
    ])
    expect(r.map((x) => x.display_name)).toEqual(['a', 'b'])
  })

  it('mock ranking excludes null scores and allows negatives', () => {
    const r = rankMocks([
      row('none'),
      row('low', { best_mock_score: -5 }),
      row('hi', { best_mock_score: 150 }),
      row('tie', { best_mock_score: 150 }),
    ])
    expect(r.map((x) => [x.display_name, x.rank])).toEqual([
      ['hi', 1],
      ['tie', 1],
      ['low', 3],
    ])
  })

  it('does not mutate its input', () => {
    const rows = [row('b', { overall_score: 1 }), row('a', { overall_score: 2 })]
    rankOverall(rows)
    expect(rows[0]!.display_name).toBe('b')
  })
})
