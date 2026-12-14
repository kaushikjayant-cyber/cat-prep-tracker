import { compareWeeks, weekScore, weeklyHistory } from './score'
import { addDays } from './dates'
import type { Mock, PlanWeek, ScoreBreakdown, Session, StageEvent, Stage, Weekday } from './types'

const W = '2026-12-14' // Monday

function planWeek(weekStart = W, perDay = 120, due = 0): PlanWeek {
  return {
    weekStart,
    phaseId: 1,
    days: Array.from({ length: 7 }, (_, i) => ({
      date: addDays(weekStart, i),
      minutes: { QA: perDay, DILR: 0, VARC: 0, Revision: 0 },
      label: '',
    })),
    assignments: [],
    dueTopicIds: Array.from({ length: due }, (_, i) => `t${i}`),
    mockDays: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

function session(date: string, minutes: number, extra: Partial<Session> = {}): Session {
  return {
    id: `s-${date}-${minutes}-${Math.random()}`,
    createdAt: '',
    updatedAt: '',
    deleted: false,
    date,
    section: 'QA',
    topicId: null,
    type: 'Practice',
    minutes,
    attempted: 0,
    correct: 0,
    note: '',
    ...extra,
  }
}

function ev(date: string, from: Stage, to: Stage, deleted = false): StageEvent {
  return {
    id: `e-${date}-${from}-${to}`,
    createdAt: '',
    updatedAt: '',
    deleted,
    topicId: 't0',
    from,
    to,
    at: '',
    date,
  }
}

function mock(date: string, extra: Partial<Mock> = {}): Mock {
  return {
    id: `m-${date}`,
    createdAt: '',
    updatedAt: '',
    deleted: false,
    date,
    name: 'M',
    kind: 'Full',
    sections: [],
    overallScore: 0,
    percentile: null,
    note: '',
    ...extra,
  }
}

function score(over: Partial<Parameters<typeof weekScore>[0]> = {}) {
  return weekScore({
    planWeek: planWeek(),
    weekStart: W,
    throughDay: 3,
    sessions: [],
    stageEvents: [],
    mocks: [],
    phaseId: 1,
    ...over,
  })
}

describe('weekScore', () => {
  it('A18: effort is pace to date and ignores later days', () => {
    const b = score({
      sessions: [session(W, 100), session('2026-12-16', 200), session('2026-12-17', 500)],
    })
    expect(b.raw.minutesPlanned).toBe(360)
    expect(b.raw.minutesLogged).toBe(300)
    expect(b.effort).toBeCloseTo(83.33, 1)
  })

  it('A19: no attempts or mocks excludes results and rescales weights', () => {
    const b = score({
      sessions: [session(W, 100)],
      stageEvents: [ev(W, 0, 1)],
      planWeek: planWeek(W, 120, 3),
    })
    expect(b.results).toBeNull()
    expect(b.weights.results).toBe(0)
    expect(b.weights.effort).toBeCloseTo(0.4 / 0.7, 5)
    expect(b.weights.coverage).toBeCloseTo(0.3 / 0.7, 5)
  })

  it('A19: with no coverage basis either, only effort carries weight 1', () => {
    const b = score({ sessions: [session(W, 60)] })
    expect(b.coverage).toBeNull()
    expect(b.weights).toEqual({ effort: 1, coverage: 0, results: 0 })
  })

  it('A20: phase 3 weights', () => {
    const b = score({
      phaseId: 3,
      planWeek: planWeek(W, 120, 3),
      sessions: [session(W, 120, { attempted: 10, correct: 7 })],
      stageEvents: [ev(W, 0, 1)],
    })
    expect(b.weights.effort).toBeCloseTo(0.3, 10)
    expect(b.weights.coverage).toBeCloseTo(0.2, 10)
    expect(b.weights.results).toBeCloseTo(0.5, 10)
  })

  it('A24: accuracy 70 and Full mock percentile 88 gives results 79', () => {
    const b = score({
      sessions: [session(W, 60, { attempted: 10, correct: 7 })],
      mocks: [mock(W, { percentile: 88 })],
    })
    expect(b.raw.accuracy).toBeCloseTo(70, 5)
    expect(b.raw.avgPercentile).toBe(88)
    expect(b.results).toBeCloseTo(79, 5)
  })

  it('results from percentile only', () => {
    const b = score({
      mocks: [mock(W, { percentile: 90 }), mock('2026-12-15', { percentile: 80 })],
    })
    expect(b.results).toBeCloseTo(85, 5)
  })

  it('A16: backward moves reduce net moves, floored at 0', () => {
    expect(score({ stageEvents: [ev(W, 0, 2), ev('2026-12-15', 2, 1)] }).raw.netStageMoves).toBe(1)
    expect(score({ stageEvents: [ev(W, 3, 1)] }).raw.netStageMoves).toBe(0)
  })

  it('coverage uses planned moves scaled by planned minutes to date', () => {
    const b = score({ planWeek: planWeek(W, 120, 7), stageEvents: [ev(W, 0, 1)] })
    expect(b.raw.plannedStageMoves).toBeCloseTo(3, 5)
    expect(b.coverage).toBeCloseTo(33.33, 1)
  })

  it('caps effort and coverage at 120', () => {
    const b = score({
      planWeek: planWeek(W, 120, 7),
      sessions: [session(W, 1000)],
      stageEvents: [ev(W, 0, 5)],
    })
    expect(b.effort).toBe(120)
    expect(b.coverage).toBe(120)
    expect(b.score).toBe(120)
  })

  it('ignores soft-deleted rows and out-of-range stage events', () => {
    const b = score({
      planWeek: planWeek(W, 120, 7),
      sessions: [session(W, 100), session(W, 500, { deleted: true })],
      stageEvents: [ev(W, 0, 1), ev('2026-12-18', 0, 3), ev('2026-12-13', 0, 3), ev(W, 1, 2, true)],
      mocks: [mock(W, { percentile: 99, deleted: true })],
    })
    expect(b.raw.minutesLogged).toBe(100)
    expect(b.raw.netStageMoves).toBe(1)
    expect(b.raw.mocks).toBe(0)
  })

  it('mock without percentile counts in raw.mocks but not in results; sectional percentile ignored', () => {
    const b = score({
      sessions: [session(W, 60, { attempted: 10, correct: 5 })],
      mocks: [mock(W), mock('2026-12-15', { kind: 'Sectional', percentile: 99 })],
    })
    expect(b.raw.mocks).toBe(2)
    expect(b.raw.avgPercentile).toBeNull()
    expect(b.results).toBeCloseTo(50, 5)
  })

  it('undefined plan week excludes effort and coverage', () => {
    const b = score({
      planWeek: undefined,
      sessions: [session(W, 60, { attempted: 10, correct: 8 })],
    })
    expect(b.effort).toBeNull()
    expect(b.coverage).toBeNull()
    expect(b.results).toBeCloseTo(80, 5)
    expect(b.score).toBe(80)
  })

  it('all components null gives score 0 and zero weights', () => {
    const b = score({ planWeek: undefined })
    expect(b.score).toBe(0)
    expect(b.weights).toEqual({ effort: 0, coverage: 0, results: 0 })
  })

  it('includes Revision minutes in planned', () => {
    const pw = planWeek()
    pw.days[0]!.minutes.Revision = 40
    expect(score({ planWeek: pw }).raw.minutesPlanned).toBe(400)
  })
})

function bd(score: number): ScoreBreakdown {
  return {
    weekStart: W,
    throughDay: 7 as Weekday,
    effort: null,
    coverage: null,
    results: null,
    weights: { effort: 0, coverage: 0, results: 0 },
    score,
    raw: {
      minutesLogged: 0,
      minutesPlanned: 0,
      netStageMoves: 0,
      plannedStageMoves: 0,
      attempted: 0,
      correct: 0,
      accuracy: null,
      mocks: 0,
      avgPercentile: null,
    },
  }
}

describe('compareWeeks', () => {
  it('A21: +3.5 is Ahead', () => {
    expect(compareWeeks(bd(85), bd(81.5))).toEqual({ verdict: 'Ahead', diff: 3.5 })
  })
  it('A22: +2.9 is Level', () => {
    expect(compareWeeks(bd(84.4), bd(81.5))).toEqual({ verdict: 'Level', diff: 2.9 })
  })
  it('exactly -3.0 is Behind', () => {
    expect(compareWeeks(bd(78.5), bd(81.5))).toEqual({ verdict: 'Behind', diff: -3 })
  })
  it('null previous is Baseline', () => {
    expect(compareWeeks(bd(50), null)).toEqual({ verdict: 'Baseline', diff: null })
  })
})

describe('weeklyHistory', () => {
  const w1 = W
  const w2 = addDays(W, 7)
  const w3 = addDays(W, 14)
  it('returns completed weeks ascending, excluding the current one', () => {
    const h = weeklyHistory({
      planWeeks: [planWeek(w3), planWeek(w1), planWeek(w2)],
      sessions: [session(w1, 840), session(addDays(w2, 6), 100)],
      stageEvents: [],
      mocks: [],
      phaseForWeek: () => 1,
      today: addDays(w3, 2),
    })
    expect(h.map((x) => x.weekStart)).toEqual([w1, w2])
    expect(h[0]!.score.throughDay).toBe(7)
    expect(h[0]!.score.effort).toBe(100)
  })

  it('a week ending today is not yet completed; empty last week scores 0', () => {
    const input = {
      planWeeks: [planWeek(w1)],
      sessions: [],
      stageEvents: [],
      mocks: [],
      phaseForWeek: () => 1 as const,
    }
    expect(weeklyHistory({ ...input, today: addDays(w1, 6) })).toEqual([])
    const h = weeklyHistory({ ...input, today: addDays(w1, 7) })
    expect(h).toHaveLength(1)
    expect(h[0]!.score.score).toBe(0)
  })
})
