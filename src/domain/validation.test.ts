import {
  MAX_DAY_MINUTES,
  defaultSettingsInput,
  deadlineInputSchema,
  fieldErrors,
  isDuplicateTopicName,
  lowMinutesWarning,
  mockInputSchema,
  sessionInputSchema,
  settingsInputSchema,
  topicInputSchema,
  weeklyMinutes,
} from './validation'
import type { z } from 'zod'

const TODAY = '2026-12-14' // a Monday
const PLAN_START = '2026-12-07'

function errorsOf(result: { success: boolean; error?: z.ZodError }): Record<string, string> {
  if (result.success || !result.error) return {}
  return fieldErrors(result.error)
}

// ---------- settings ----------

describe('settingsInputSchema', () => {
  const schema = settingsInputSchema(TODAY)
  const base = defaultSettingsInput(TODAY)

  it('accepts the defaults', () => {
    expect(schema.safeParse(base).success).toBe(true)
  })

  it('defaults: exam 2027-11-28, planStart = Monday of today, minutes and slots', () => {
    expect(defaultSettingsInput('2026-12-17')).toEqual({
      examDate: '2027-11-28',
      planStart: '2026-12-14',
      weekdayMinutes: 120,
      saturdayMinutes: 240,
      sundayMinutes: 240,
      weekdaySlot: '19:00',
      weekendSlot: '10:00',
      streak: { weekdayMinutes: 60, weekendMinutes: 180 },
    })
  })

  it('A2: rejects an exam date 10 days away with the message', () => {
    const r = schema.safeParse({ ...base, examDate: '2026-12-24' })
    expect(r.success).toBe(false)
    expect(errorsOf(r)).toEqual({ examDate: 'Exam date must be at least 14 days away' })
  })

  it('A2: accepts an exam date exactly 14 days away; 13 rejected', () => {
    expect(schema.safeParse({ ...base, examDate: '2026-12-28' }).success).toBe(true)
    expect(schema.safeParse({ ...base, examDate: '2026-12-27' }).success).toBe(false)
  })

  it('rejects past exam dates and invalid dates', () => {
    expect(schema.safeParse({ ...base, examDate: '2026-01-01' }).success).toBe(false)
    expect(errorsOf(schema.safeParse({ ...base, examDate: '2027-02-30' }))).toEqual({
      examDate: 'Enter a valid date',
    })
    expect(schema.safeParse({ ...base, planStart: 'nope' }).success).toBe(false)
  })

  const ranges: [keyof typeof base, number, number][] = [
    ['weekdayMinutes', 15, 300],
    ['saturdayMinutes', 0, 600],
    ['sundayMinutes', 0, 600],
  ]
  it.each(ranges)('%s boundaries %i..%i', (field, min, max) => {
    const ok = (v: number) => schema.safeParse({ ...base, [field]: v }).success
    expect(ok(min)).toBe(true)
    expect(ok(max)).toBe(true)
    expect(ok(min - 1)).toBe(false)
    expect(ok(max + 1)).toBe(false)
  })

  it('rejects non-integer minutes', () => {
    expect(schema.safeParse({ ...base, weekdayMinutes: 60.5 }).success).toBe(false)
  })

  it.each([
    ['weekdayMinutes', 0, 600],
    ['weekendMinutes', 0, 960],
  ] as const)('streak.%s boundaries %i..%i', (field, min, max) => {
    const ok = (v: number) =>
      schema.safeParse({ ...base, streak: { ...base.streak, [field]: v } }).success
    expect(ok(min)).toBe(true)
    expect(ok(max)).toBe(true)
    expect(ok(min - 1)).toBe(false)
    expect(ok(max + 1)).toBe(false)
  })

  it('streak defaults to 60/180 when omitted', () => {
    const rest: Partial<typeof base> = { ...base }
    delete rest.streak
    const r = schema.parse(rest)
    expect(r.streak).toEqual({ weekdayMinutes: 60, weekendMinutes: 180 })
    expect(schema.parse({ ...rest, streak: {} }).streak).toEqual({
      weekdayMinutes: 60,
      weekendMinutes: 180,
    })
  })

  it('slot times: 24:00 rejected, 07:05, 00:00 and 23:59 accepted', () => {
    const ok = (v: string) => schema.safeParse({ ...base, weekdaySlot: v, weekendSlot: v }).success
    expect(ok('24:00')).toBe(false)
    expect(ok('7:05')).toBe(false)
    expect(ok('12:60')).toBe(false)
    expect(ok('07:05')).toBe(true)
    expect(ok('00:00')).toBe(true)
    expect(ok('23:59')).toBe(true)
  })
})

describe('weeklyMinutes / lowMinutesWarning', () => {
  it('defaults give 1080 weekly minutes and no warning', () => {
    const d = defaultSettingsInput(TODAY)
    expect(weeklyMinutes(d)).toBe(1080)
    expect(lowMinutesWarning(d)).toBe(false)
  })

  it('warns at weekday 15, Saturday 0, Sunday 0 (75 min)', () => {
    expect(lowMinutesWarning({ weekdayMinutes: 15, saturdayMinutes: 0, sundayMinutes: 0 })).toBe(
      true,
    )
  })

  it('threshold is < 300', () => {
    expect(lowMinutesWarning({ weekdayMinutes: 60, saturdayMinutes: 0, sundayMinutes: 0 })).toBe(
      false,
    )
    expect(lowMinutesWarning({ weekdayMinutes: 59, saturdayMinutes: 4, sundayMinutes: 0 })).toBe(
      true,
    )
  })
})

// ---------- topics ----------

describe('topicInputSchema', () => {
  const base = { section: 'QA', group: 'Arithmetic', name: 'Mixtures' }

  it('trims and defaults estimate to 4', () => {
    expect(
      topicInputSchema.parse({ ...base, group: '  Arithmetic ', name: ' Mixtures  ' }),
    ).toEqual({
      section: 'QA',
      group: 'Arithmetic',
      name: 'Mixtures',
      estimateHours: 4,
    })
  })

  it('rejects unknown section and blank names', () => {
    expect(topicInputSchema.safeParse({ ...base, section: 'GK' }).success).toBe(false)
    expect(topicInputSchema.safeParse({ ...base, name: '   ' }).success).toBe(false)
    expect(topicInputSchema.safeParse({ ...base, group: '' }).success).toBe(false)
  })

  it('length limits: group 40, name 60', () => {
    expect(topicInputSchema.safeParse({ ...base, group: 'g'.repeat(40) }).success).toBe(true)
    expect(topicInputSchema.safeParse({ ...base, group: 'g'.repeat(41) }).success).toBe(false)
    expect(topicInputSchema.safeParse({ ...base, name: 'n'.repeat(60) }).success).toBe(true)
    expect(topicInputSchema.safeParse({ ...base, name: 'n'.repeat(61) }).success).toBe(false)
  })

  it('estimate boundaries 0.5..40', () => {
    const ok = (v: number) => topicInputSchema.safeParse({ ...base, estimateHours: v }).success
    expect(ok(0.5)).toBe(true)
    expect(ok(40)).toBe(true)
    expect(ok(0.4)).toBe(false)
    expect(ok(40.5)).toBe(false)
  })
})

describe('isDuplicateTopicName', () => {
  const topics = [
    { id: 't1', section: 'QA' as const, name: 'Percentages', deleted: false },
    { id: 't2', section: 'QA' as const, name: 'Old topic', deleted: true },
    { id: 't3', section: 'DILR' as const, name: 'Games', deleted: false },
  ]

  it('is case-insensitive and trims', () => {
    expect(isDuplicateTopicName(topics, 'QA', '  percentages ')).toBe(true)
  })
  it('is scoped to the section', () => {
    expect(isDuplicateTopicName(topics, 'VARC', 'Percentages')).toBe(false)
  })
  it('ignores deleted topics', () => {
    expect(isDuplicateTopicName(topics, 'QA', 'old topic')).toBe(false)
  })
  it('ignores the topic being edited', () => {
    expect(isDuplicateTopicName(topics, 'QA', 'Percentages', 't1')).toBe(false)
  })
})

// ---------- sessions ----------

describe('sessionInputSchema', () => {
  const schema = sessionInputSchema({ today: TODAY, planStart: PLAN_START })
  const base = { date: TODAY, section: 'QA', minutes: 45 }

  it('applies defaults', () => {
    expect(schema.parse(base)).toEqual({
      date: TODAY,
      section: 'QA',
      topicId: null,
      type: 'Practice',
      minutes: 45,
      attempted: 0,
      correct: 0,
      note: '',
    })
  })

  it('A11: correct > attempted rejected on path correct', () => {
    const r = schema.safeParse({ ...base, attempted: 10, correct: 11 })
    expect(r.success).toBe(false)
    expect(errorsOf(r)).toEqual({ correct: "Correct can't be more than attempted" })
    expect(schema.safeParse({ ...base, attempted: 10, correct: 10 }).success).toBe(true)
  })

  it("A13: tomorrow's date rejected", () => {
    expect(errorsOf(schema.safeParse({ ...base, date: '2026-12-15' }))).toEqual({
      date: "Date can't be in the future",
    })
  })

  it('date before plan start rejected; plan start accepted', () => {
    expect(schema.safeParse({ ...base, date: '2026-12-06' }).success).toBe(false)
    expect(schema.safeParse({ ...base, date: PLAN_START }).success).toBe(true)
  })

  it('rejects invalid date strings and unknown type', () => {
    expect(schema.safeParse({ ...base, date: '2026-13-01' }).success).toBe(false)
    expect(schema.safeParse({ ...base, type: 'Nap' }).success).toBe(false)
  })

  it.each([
    ['minutes', 5, 600],
    ['attempted', 0, 300],
  ] as const)('%s boundaries %i..%i', (field, min, max) => {
    const ok = (v: number) => schema.safeParse({ ...base, [field]: v }).success
    expect(ok(min)).toBe(true)
    expect(ok(max)).toBe(true)
    expect(ok(min - 1)).toBe(false)
    expect(ok(max + 1)).toBe(false)
  })

  it('correct boundaries 0..300', () => {
    const ok = (v: number) => schema.safeParse({ ...base, attempted: 300, correct: v }).success
    expect(ok(0)).toBe(true)
    expect(ok(300)).toBe(true)
    expect(ok(-1)).toBe(false)
    expect(ok(301)).toBe(false)
  })

  it('note up to 500 chars', () => {
    expect(schema.safeParse({ ...base, note: 'x'.repeat(500) }).success).toBe(true)
    expect(schema.safeParse({ ...base, note: 'x'.repeat(501) }).success).toBe(false)
  })

  it('MAX_DAY_MINUTES is 960', () => {
    expect(MAX_DAY_MINUTES).toBe(960)
  })
})

// ---------- mocks ----------

describe('mockInputSchema', () => {
  const schema = mockInputSchema(TODAY)
  const sec = { section: 'QA', attempted: 20, correct: 12, wrong: 6, score: 30 }
  const base = { date: TODAY, name: 'SIMCAT 1', kind: 'Full', sections: [sec], overallScore: 30 }

  it('accepts a valid mock and defaults percentile null, note empty', () => {
    const r = schema.parse(base)
    expect(r.percentile).toBeNull()
    expect(r.note).toBe('')
  })

  it('A30: correct + wrong > attempted rejected', () => {
    const r = schema.safeParse({ ...base, sections: [{ ...sec, correct: 15, wrong: 6 }] })
    expect(r.success).toBe(false)
    expect(Object.values(errorsOf(r))).toContain("Correct + wrong can't exceed attempted")
    expect(
      schema.safeParse({ ...base, sections: [{ ...sec, correct: 14, wrong: 6 }] }).success,
    ).toBe(true)
  })

  it('duplicate sections rejected', () => {
    expect(schema.safeParse({ ...base, sections: [sec, sec] }).success).toBe(false)
  })

  it('needs 1 to 3 sections', () => {
    expect(schema.safeParse({ ...base, sections: [] }).success).toBe(false)
    const three = (['VARC', 'DILR', 'QA'] as const).map((s) => ({ ...sec, section: s }))
    expect(schema.safeParse({ ...base, sections: three }).success).toBe(true)
    expect(schema.safeParse({ ...base, sections: [...three, sec] }).success).toBe(false)
  })

  it('percentile: 88.123 rejected, 88.12 accepted, null accepted', () => {
    expect(schema.safeParse({ ...base, percentile: 88.123 }).success).toBe(false)
    expect(schema.parse({ ...base, percentile: 88.12 }).percentile).toBe(88.12)
    expect(schema.safeParse({ ...base, percentile: null }).success).toBe(true)
  })

  it('percentile boundaries 0..100', () => {
    const ok = (v: number) => schema.safeParse({ ...base, percentile: v }).success
    expect(ok(0)).toBe(true)
    expect(ok(100)).toBe(true)
    expect(ok(-1)).toBe(false)
    expect(ok(101)).toBe(false)
  })

  it('future date rejected', () => {
    expect(schema.safeParse({ ...base, date: '2026-12-15' }).success).toBe(false)
  })

  it('name trimmed 1..60', () => {
    expect(schema.safeParse({ ...base, name: '  ' }).success).toBe(false)
    expect(schema.safeParse({ ...base, name: 'n'.repeat(60) }).success).toBe(true)
    expect(schema.safeParse({ ...base, name: 'n'.repeat(61) }).success).toBe(false)
  })

  it('section attempted boundaries 0..100', () => {
    const ok = (v: number) =>
      schema.safeParse({ ...base, sections: [{ ...sec, attempted: v, correct: 0, wrong: 0 }] })
        .success
    expect(ok(0)).toBe(true)
    expect(ok(100)).toBe(true)
    expect(ok(-1)).toBe(false)
    expect(ok(101)).toBe(false)
  })

  it('section correct and wrong min 0', () => {
    expect(schema.safeParse({ ...base, sections: [{ ...sec, correct: -1 }] }).success).toBe(false)
    expect(schema.safeParse({ ...base, sections: [{ ...sec, wrong: -1 }] }).success).toBe(false)
    expect(
      schema.safeParse({ ...base, sections: [{ ...sec, correct: 0, wrong: 0 }] }).success,
    ).toBe(true)
  })

  it('section score boundaries -100..300', () => {
    const ok = (v: number) =>
      schema.safeParse({ ...base, sections: [{ ...sec, score: v }] }).success
    expect(ok(-100)).toBe(true)
    expect(ok(300)).toBe(true)
    expect(ok(-101)).toBe(false)
    expect(ok(301)).toBe(false)
  })

  it('overall score boundaries -300..900', () => {
    const ok = (v: number) => schema.safeParse({ ...base, overallScore: v }).success
    expect(ok(-300)).toBe(true)
    expect(ok(900)).toBe(true)
    expect(ok(-301)).toBe(false)
    expect(ok(901)).toBe(false)
  })
})

// ---------- deadlines ----------

describe('deadlineInputSchema', () => {
  const schema = deadlineInputSchema(TODAY)
  const base = { title: 'Finish Arithmetic', date: '2027-01-31' }

  it('applies defaults', () => {
    expect(schema.parse(base)).toEqual({ ...base, linkedTopicIds: [], targetStage: null })
  })

  it('date today accepted, yesterday rejected', () => {
    expect(schema.safeParse({ ...base, date: TODAY }).success).toBe(true)
    expect(schema.safeParse({ ...base, date: '2026-12-13' }).success).toBe(false)
  })

  it('title trimmed 1..80', () => {
    expect(schema.safeParse({ ...base, title: ' ' }).success).toBe(false)
    expect(schema.safeParse({ ...base, title: 't'.repeat(80) }).success).toBe(true)
    expect(schema.safeParse({ ...base, title: 't'.repeat(81) }).success).toBe(false)
  })

  it('targetStage 0..5 or null', () => {
    const ok = (v: unknown) => schema.safeParse({ ...base, targetStage: v }).success
    expect(ok(0)).toBe(true)
    expect(ok(5)).toBe(true)
    expect(ok(null)).toBe(true)
    expect(ok(-1)).toBe(false)
    expect(ok(6)).toBe(false)
    expect(ok(2.5)).toBe(false)
  })
})

// ---------- fieldErrors ----------

describe('fieldErrors', () => {
  it('maps dotted paths to the first message', () => {
    const r = mockInputSchema(TODAY).safeParse({
      date: '2026-12-15',
      name: '',
      kind: 'Full',
      sections: [{ section: 'QA', attempted: 101, correct: 0, wrong: 0, score: 0 }],
      overallScore: 0,
    })
    expect(errorsOf(r)).toEqual({
      date: "Date can't be in the future",
      name: 'Enter a name',
      'sections.0.attempted': 'Must be at most 100',
    })
  })

  it('session example', () => {
    const r = sessionInputSchema({ today: TODAY, planStart: PLAN_START }).safeParse({
      date: TODAY,
      section: 'QA',
      minutes: 30,
      attempted: 1,
      correct: 2,
    })
    expect(errorsOf(r)).toEqual({ correct: "Correct can't be more than attempted" })
  })
})
