import { computeStreak } from './streak'

const thresholds = { weekdayMinutes: 60, weekendMinutes: 180 }
const planStart = '2026-12-14' // Monday

function run(dailyMinutes: Record<string, number>, today: string, start = planStart) {
  return computeStreak({ dailyMinutes, thresholds, planStart: start, today })
}

describe('computeStreak', () => {
  it('A25: a miss is absorbed by the weekly token', () => {
    const r = run({ '2026-12-14': 60, '2026-12-15': 40, '2026-12-16': 60 }, '2026-12-17')
    expect(r.current).toBe(2)
    expect(r.tokenUsedThisWeek).toBe(true)
    expect(r.tokenAvailable).toBe(false)
  })

  it('A26: a second miss in the same week resets, longest kept', () => {
    const r = run(
      { '2026-12-14': 60, '2026-12-15': 40, '2026-12-16': 60, '2026-12-17': 30 },
      '2026-12-18',
    )
    expect(r.current).toBe(0)
    expect(r.longest).toBe(2)
  })

  it('A27: Saturday 150 does not qualify, 180 does', () => {
    const base = {
      '2026-12-14': 60,
      '2026-12-15': 60,
      '2026-12-16': 60,
      '2026-12-17': 60,
      '2026-12-18': 60,
    }
    expect(run({ ...base, '2026-12-19': 150 }, '2026-12-19').qualifiesToday).toBe(false)
    expect(run({ ...base, '2026-12-19': 150 }, '2026-12-19').minutesToKeep).toBe(30)
    const ok = run({ ...base, '2026-12-19': 180 }, '2026-12-19')
    expect(ok.qualifiesToday).toBe(true)
    expect(ok.current).toBe(6)
  })

  it('A28: today not yet qualified keeps yesterday streak and reports minutes to keep', () => {
    const r = run({ '2026-12-14': 60, '2026-12-15': 60, '2026-12-16': 30 }, '2026-12-16')
    expect(r.current).toBe(2)
    expect(r.minutesToKeep).toBe(30)
    expect(r.qualifiesToday).toBe(false)
  })

  it('today qualifying adds one and minutesToKeep is 0', () => {
    const r = run({ '2026-12-14': 60, '2026-12-15': 75 }, '2026-12-15')
    expect(r.current).toBe(2)
    expect(r.longest).toBe(2)
    expect(r.minutesToKeep).toBe(0)
    expect(r.qualifiesToday).toBe(true)
  })

  it('token resets each Monday', () => {
    const data: Record<string, number> = {}
    for (let d = 14; d <= 23; d++) data[`2026-12-${d}`] = 200
    data['2026-12-15'] = 0 // week 1 miss, absorbed
    data['2026-12-22'] = 10 // week 2 miss, absorbed by a fresh token
    const r = run(data, '2026-12-24')
    expect(r.current).toBe(8)
    expect(r.tokenUsedThisWeek).toBe(true)
  })

  it('token is available again on a new Monday', () => {
    const r = run({ '2026-12-14': 60, '2026-12-15': 0 }, '2026-12-21')
    expect(r.tokenUsedThisWeek).toBe(false)
    expect(r.tokenAvailable).toBe(true)
  })

  it('carries across week and year boundaries', () => {
    const data: Record<string, number> = {}
    for (let d = 28; d <= 31; d++) data[`2026-12-${d}`] = 200
    for (let d = 1; d <= 3; d++) data[`2027-01-0${d}`] = 200
    const r = run(data, '2027-01-04', '2026-12-28')
    expect(r.current).toBe(7)
    expect(r.longest).toBe(7)
    expect(r.tokenUsedThisWeek).toBe(false)
  })

  it('a miss on the first day of a new year week uses that week token', () => {
    const data: Record<string, number> = {}
    for (let d = 28; d <= 31; d++) data[`2026-12-${d}`] = 200
    data['2027-01-02'] = 200
    data['2027-01-03'] = 200
    const r = run(data, '2027-01-04', '2026-12-28')
    expect(r.current).toBe(6)
  })

  it('today before planStart gives zeros', () => {
    const r = run({}, '2026-12-13')
    expect(r).toEqual({
      current: 0,
      longest: 0,
      tokenUsedThisWeek: false,
      tokenAvailable: true,
      qualifiesToday: false,
      minutesToKeep: 180,
    })
    expect(run({}, '2026-12-11').minutesToKeep).toBe(60)
  })

  it('ignores days before planStart', () => {
    const r = run(
      { '2026-12-10': 500, '2026-12-11': 500, '2026-12-12': 500, '2026-12-13': 500 },
      '2026-12-14',
    )
    expect(r.current).toBe(0)
    expect(r.longest).toBe(0)
  })

  it('first plan day missed uses token, streak stays 0', () => {
    const r = run({}, '2026-12-15')
    expect(r.current).toBe(0)
    expect(r.tokenUsedThisWeek).toBe(true)
  })

  it('retains longest after a reset', () => {
    const r = run(
      {
        '2026-12-14': 60,
        '2026-12-15': 60,
        '2026-12-16': 60,
        '2026-12-17': 0,
        '2026-12-18': 0,
        '2026-12-19': 180,
      },
      '2026-12-20',
    )
    expect(r.longest).toBe(3)
    expect(r.current).toBe(1)
  })

  it('is pure and recomputes when history changes', () => {
    const data = { '2026-12-14': 60, '2026-12-15': 0, '2026-12-16': 0 }
    const a = run(data, '2026-12-17')
    expect(run(data, '2026-12-17')).toEqual(a)
    expect(a.current).toBe(0)
    const b = run({ ...data, '2026-12-16': 60 }, '2026-12-17')
    expect(b.current).toBe(2)
    expect(data['2026-12-16']).toBe(0)
  })
})
