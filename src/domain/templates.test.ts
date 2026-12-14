import { emptyBuckets, isMockDay, sumBuckets, weekTemplate } from './templates'
import type { MinutesByBucket, PhaseId } from './types'

const defaults = { weekdayMinutes: 120, saturdayMinutes: 240, sundayMinutes: 240 }

function weekTotals(days: { minutes: MinutesByBucket }[]): MinutesByBucket {
  const t = emptyBuckets()
  for (const d of days)
    for (const k of Object.keys(t) as (keyof MinutesByBucket)[]) t[k] += d.minutes[k]
  return t
}

describe('weekTemplate', () => {
  it('A3: default phase 1 week = QA 405, DILR 310, VARC 245, Revision 120', () => {
    const days = weekTemplate({ phaseId: 1, ...defaults, weekIndexInPhase: 0 })
    expect(days).toHaveLength(7)
    expect(weekTotals(days)).toEqual({ QA: 405, DILR: 310, VARC: 245, Revision: 120 })
    expect(days[0]!.minutes).toEqual({ QA: 95, DILR: 0, VARC: 25, Revision: 0 })
    expect(days[1]!.minutes).toEqual({ QA: 0, DILR: 95, VARC: 25, Revision: 0 })
    expect(days[5]!.minutes).toEqual({ QA: 120, DILR: 60, VARC: 60, Revision: 0 })
    expect(days[6]).toEqual({
      minutes: { QA: 0, DILR: 60, VARC: 60, Revision: 120 },
      label: 'Revision + weak topics',
    })
    expect(days[0]!.label).toBe('')
  })

  it('every day sums exactly to its setting (90/200/175) across phases and week indexes', () => {
    const settings = { weekdayMinutes: 90, saturdayMinutes: 200, sundayMinutes: 175 }
    for (const phaseId of [1, 2, 3] as PhaseId[]) {
      for (let k = 0; k <= 5; k++) {
        const days = weekTemplate({ phaseId, ...settings, weekIndexInPhase: k })
        days.slice(0, 5).forEach((d) => expect(sumBuckets(d.minutes)).toBe(90))
        expect(sumBuckets(days[5]!.minutes)).toBe(200)
        expect(sumBuckets(days[6]!.minutes)).toBe(175)
      }
    }
  })

  it('A4: Saturday 0 gives an all-zero, unlabeled Saturday', () => {
    for (const phaseId of [1, 2, 3] as PhaseId[]) {
      for (const k of [0, 1]) {
        const sat = weekTemplate({
          phaseId,
          ...defaults,
          saturdayMinutes: 0,
          weekIndexInPhase: k,
        })[5]!
        expect(sat).toEqual({ minutes: emptyBuckets(), label: '' })
        expect(isMockDay(sat)).toBe(false)
      }
    }
  })

  it('weekday 60 scales to QA 48 + VARC 12 on Monday', () => {
    const days = weekTemplate({ phaseId: 1, ...defaults, weekdayMinutes: 60, weekIndexInPhase: 0 })
    expect(days[0]!.minutes).toEqual({ QA: 48, DILR: 0, VARC: 12, Revision: 0 })
  })

  it('phase 2: odd Saturdays are full mocks, even Saturdays rotate sectionals VARC/DILR/QA', () => {
    const sat = (k: number) => weekTemplate({ phaseId: 2, ...defaults, weekIndexInPhase: k })[5]!
    expect(isMockDay(sat(1))).toBe(true)
    expect(sat(1).label).toBe('Full mock + analysis')
    expect(sat(1).minutes).toEqual({ QA: 80, DILR: 80, VARC: 80, Revision: 0 })
    expect(sat(0)).toEqual({
      minutes: { QA: 0, DILR: 0, VARC: 240, Revision: 0 },
      label: 'Sectional test (VARC) + analysis',
    })
    expect(sat(2).label).toBe('Sectional test (DILR) + analysis')
    expect(sat(4).label).toBe('Sectional test (QA) + analysis')
    expect(sat(6).label).toBe('Sectional test (VARC) + analysis')
    expect(isMockDay(sat(0))).toBe(false)
  })

  it('phase 2 weekdays and Sunday match phase 1', () => {
    const p1 = weekTemplate({ phaseId: 1, ...defaults, weekIndexInPhase: 0 })
    const p2 = weekTemplate({ phaseId: 2, ...defaults, weekIndexInPhase: 0 })
    expect([...p2.slice(0, 5), p2[6]]).toEqual([...p1.slice(0, 5), p1[6]])
  })

  it('phase 3: Saturday always a mock, Sunday a mock only on odd week index', () => {
    for (let k = 0; k <= 5; k++) {
      const days = weekTemplate({ phaseId: 3, ...defaults, weekIndexInPhase: k })
      expect(isMockDay(days[5]!)).toBe(true)
      expect(isMockDay(days[6]!)).toBe(k % 2 === 1)
      expect(days[0]!.label).toBe('Weak-topic drill')
    }
    const odd = weekTemplate({ phaseId: 3, ...defaults, weekIndexInPhase: 1 })
    expect(odd[6]!.label).toBe('Second full mock + analysis')
  })

  it('full-mock split gives the remainder to QA', () => {
    const sat = weekTemplate({
      phaseId: 3,
      ...defaults,
      saturdayMinutes: 200,
      weekIndexInPhase: 0,
    })[5]!
    expect(sat.minutes).toEqual({ QA: 68, DILR: 66, VARC: 66, Revision: 0 })
  })

  it('weekday 0 gives all-zero weekdays', () => {
    const days = weekTemplate({ phaseId: 1, ...defaults, weekdayMinutes: 0, weekIndexInPhase: 0 })
    days.slice(0, 5).forEach((d) => expect(d).toEqual({ minutes: emptyBuckets(), label: '' }))
  })
})
