/** Weekly study templates per phase (spec B3). Minutes per day always sum to the day's setting. */
import type { MinutesByBucket, PhaseId, Section } from './types'

export interface DayTemplate {
  minutes: MinutesByBucket
  label: string
}

export function emptyBuckets(): MinutesByBucket {
  return { QA: 0, DILR: 0, VARC: 0, Revision: 0 }
}

export function sumBuckets(m: MinutesByBucket): number {
  return m.QA + m.DILR + m.VARC + m.Revision
}

/** Case-insensitive so 'Second full mock + analysis' counts too. */
export function isMockDay(t: DayTemplate): boolean {
  return t.label.toLowerCase().includes('full mock')
}

const day = (minutes: Partial<MinutesByBucket>, label = ''): DayTemplate => ({
  minutes: { ...emptyBuckets(), ...minutes },
  label,
})

/** Weekday: main section ≈ 95/120 of the time, VARC (2 RCs) the rest. */
function weekday(main: 'QA' | 'DILR', w: number, label = ''): DayTemplate {
  const m = Math.round((w * 95) / 120)
  return day({ [main]: m, VARC: w - m }, label)
}

function phase1Saturday(s: number): DayTemplate {
  const qa = Math.round(s / 2)
  const dilr = Math.round(s / 4)
  return day({ QA: qa, DILR: dilr, VARC: s - qa - dilr })
}

function phase1Sunday(u: number): DayTemplate {
  const dilr = Math.round(u / 4)
  const varc = Math.round(u / 4)
  return day({ DILR: dilr, VARC: varc, Revision: u - dilr - varc }, 'Revision + weak topics')
}

/** Even three-way split; remainder to QA. */
function fullMock(s: number, label: string): DayTemplate {
  const each = Math.floor(s / 3)
  return day({ QA: s - 2 * each, DILR: each, VARC: each }, label)
}

const SECTIONAL_ROTATION: readonly Section[] = ['VARC', 'DILR', 'QA']

export function weekTemplate(input: {
  phaseId: PhaseId
  weekdayMinutes: number
  saturdayMinutes: number
  sundayMinutes: number
  weekIndexInPhase: number
}): DayTemplate[] {
  const {
    phaseId,
    weekdayMinutes: w,
    saturdayMinutes: s,
    sundayMinutes: u,
    weekIndexInPhase: k,
  } = input
  const odd = k % 2 === 1
  const wdLabel = phaseId === 3 ? 'Weak-topic drill' : ''

  const weekdays = (['QA', 'DILR', 'QA', 'DILR', 'QA'] as const).map((main) =>
    w === 0 ? day({}) : weekday(main, w, wdLabel),
  )

  let sat: DayTemplate
  if (s === 0) sat = day({})
  else if (phaseId === 1) sat = phase1Saturday(s)
  else if (phaseId === 3 || odd) sat = fullMock(s, 'Full mock + analysis')
  else {
    const section = SECTIONAL_ROTATION[(k / 2) % 3]!
    sat = day({ [section]: s }, `Sectional test (${section}) + analysis`)
  }

  let sun: DayTemplate
  if (u === 0) sun = day({})
  else if (phaseId === 3 && odd) sun = fullMock(u, 'Second full mock + analysis')
  else sun = phase1Sunday(u)

  return [...weekdays, sat, sun]
}
