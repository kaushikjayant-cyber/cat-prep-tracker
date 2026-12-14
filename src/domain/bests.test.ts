import { newBests, personalBests, type PersonalBests } from './bests'
import { baseRecord } from './ids'
import type { Mock, ScoreBreakdown, Session } from './types'

const sc = (weekStart: string, score: number, minutes: number, moves: number) => ({
  weekStart,
  score: {
    weekStart,
    throughDay: 7,
    effort: null,
    coverage: null,
    results: null,
    weights: { effort: 0, coverage: 0, results: 0 },
    score,
    raw: {
      minutesLogged: minutes,
      minutesPlanned: 0,
      netStageMoves: moves,
      plannedStageMoves: 0,
      attempted: 0,
      correct: 0,
      accuracy: null,
      mocks: 0,
      avgPercentile: null,
    },
  } as ScoreBreakdown,
})
const ses = (
  date: string,
  section: Session['section'],
  attempted: number,
  correct: number,
): Session => ({
  ...baseRecord(),
  date,
  section,
  topicId: null,
  type: 'Practice',
  minutes: 30,
  attempted,
  correct,
  note: '',
})
const mock = (date: string, kind: Mock['kind'], percentile: number | null): Mock => ({
  ...baseRecord(),
  date,
  name: 'm',
  kind,
  sections: [],
  overallScore: 0,
  percentile,
  note: '',
})
const none = { history: [], sessions: [], mocks: [], longestStreak: 0 }

describe('personalBests', () => {
  it('picks the highest week and its date for score, minutes and stage moves', () => {
    const b = personalBests({
      ...none,
      history: [
        sc('2026-12-14', 70, 600, 2),
        sc('2026-12-21', 85, 500, 3),
        sc('2026-12-28', 60, 700, 1),
      ],
    })
    expect(b.highestWeeklyScore).toEqual({ value: 85, date: '2026-12-21' })
    expect(b.mostMinutesInWeek).toEqual({ value: 700, date: '2026-12-28' })
    expect(b.mostStageMovesInWeek).toEqual({ value: 3, date: '2026-12-21' })
  })

  it('earliest week wins ties', () => {
    const b = personalBests({
      ...none,
      history: [sc('2026-12-14', 80, 1, 1), sc('2026-12-21', 80, 1, 1)],
    })
    expect(b.highestWeeklyScore!.date).toBe('2026-12-14')
  })

  it('section accuracy needs at least 30 attempted in the week', () => {
    const few = personalBests({ ...none, sessions: [ses('2026-12-14', 'QA', 29, 29)] })
    expect(few.bestSectionAccuracy).toBeNull()
    const ok = personalBests({
      ...none,
      sessions: [
        ses('2026-12-14', 'QA', 20, 15),
        ses('2026-12-15', 'QA', 20, 15),
        ses('2026-12-14', 'DILR', 40, 20),
      ],
    })
    expect(ok.bestSectionAccuracy).toEqual({ value: 75, date: '2026-12-14', section: 'QA' })
  })

  it('best percentile counts only full mocks with a percentile', () => {
    const b = personalBests({
      ...none,
      mocks: [
        mock('2027-03-01', 'Full', 80),
        mock('2027-03-08', 'Sectional', 99),
        mock('2027-03-15', 'Full', null),
        mock('2027-03-22', 'Full', 91.5),
      ],
    })
    expect(b.bestPercentile).toEqual({ value: 91.5, date: '2027-03-22' })
  })

  it('streak best appears only when above zero', () => {
    expect(personalBests(none).longestStreak).toBeNull()
    expect(personalBests({ ...none, longestStreak: 12 }).longestStreak!.value).toBe(12)
  })
})

describe('newBests (A29)', () => {
  const empty = personalBests(none)
  it('reports old and new values when a record is broken', () => {
    const prev = personalBests({ ...none, history: [sc('2026-12-14', 70, 600, 2)] })
    const next = personalBests({
      ...none,
      history: [sc('2026-12-14', 70, 600, 2), sc('2026-12-21', 85, 500, 2)],
    })
    expect(newBests(prev, next)).toEqual([{ key: 'highestWeeklyScore', old: 70, value: 85 }])
  })
  it('first-ever record has old = null; unchanged records are not reported', () => {
    const next = personalBests({ ...none, history: [sc('2026-12-14', 70, 600, 2)] })
    expect(newBests(empty, next).map((b) => b.old)).toEqual([null, null, null])
    expect(newBests(next, next as PersonalBests)).toEqual([])
  })
})
