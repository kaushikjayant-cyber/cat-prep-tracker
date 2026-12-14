/**
 * Input validation for every user-editable form (plan T4; spec B1, B2, B5, B6, B7).
 * Pure: imports only zod and other domain modules. Messages are short plain English
 * because forms show them inline.
 */
import { z } from 'zod'
import { addDays, isLocalDate, weekStart } from './dates'
import { SECTIONS, SESSION_TYPES } from './types'
import type { LocalDate, Section, Topic } from './types'

/** Spec B5: total logged minutes for one day may not exceed this. */
export const MAX_DAY_MINUTES = 960

/** Minimum gap between today and the exam date (spec B1). */
const MIN_EXAM_LEAD_DAYS = 14

// ---------- building blocks ----------

function intIn(min: number, max: number) {
  return z
    .number({ error: 'Enter a number' })
    .int('Must be a whole number')
    .min(min, `Must be at least ${min}`)
    .max(max, `Must be at most ${max}`)
}

function numIn(min: number, max: number) {
  return z
    .number({ error: 'Enter a number' })
    .min(min, `Must be at least ${min}`)
    .max(max, `Must be at most ${max}`)
}

function text(min: number, max: number, requiredMsg: string) {
  return z
    .string({ error: requiredMsg })
    .trim()
    .min(min, requiredMsg)
    .max(max, `Keep it to ${max} characters or fewer`)
}

const note = z.string().max(500, 'Keep the note to 500 characters or fewer').default('')

/**
 * A `YYYY-MM-DD` date with optional bounds. Bounds are checked only once the
 * value is a real date, so the user sees one message at a time.
 */
function localDate(
  opts: {
    min?: { date: LocalDate; message: string }
    max?: { date: LocalDate; message: string }
  } = {},
) {
  return z.string({ error: 'Enter a valid date' }).superRefine((v, ctx) => {
    if (!isLocalDate(v)) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid date' })
      return
    }
    if (opts.min && v < opts.min.date) ctx.addIssue({ code: 'custom', message: opts.min.message })
    if (opts.max && v > opts.max.date) ctx.addIssue({ code: 'custom', message: opts.max.message })
  })
}

const section = z.enum(SECTIONS, { error: 'Pick a section' })

const SLOT_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const slot = z.string({ error: 'Enter a time' }).regex(SLOT_RE, 'Use a 24-hour time like 19:00')

// ---------- settings (B1) ----------

export function settingsInputSchema(today: LocalDate) {
  return z.object({
    examDate: localDate({
      min: {
        date: addDays(today, MIN_EXAM_LEAD_DAYS),
        message: 'Exam date must be at least 14 days away',
      },
    }),
    planStart: localDate(),
    weekdayMinutes: intIn(15, 300),
    saturdayMinutes: intIn(0, 600),
    sundayMinutes: intIn(0, 600),
    weekdaySlot: slot,
    weekendSlot: slot,
    streak: z
      .object({
        weekdayMinutes: intIn(0, 600).default(60),
        weekendMinutes: intIn(0, 960).default(180),
      })
      .default({ weekdayMinutes: 60, weekendMinutes: 180 }),
  })
}

export type SettingsInput = z.output<ReturnType<typeof settingsInputSchema>>

/** Setup form defaults (spec B1). */
export function defaultSettingsInput(today: LocalDate): SettingsInput {
  return {
    examDate: '2027-11-28',
    planStart: weekStart(today),
    weekdayMinutes: 120,
    saturdayMinutes: 240,
    sundayMinutes: 240,
    weekdaySlot: '19:00',
    weekendSlot: '10:00',
    streak: { weekdayMinutes: 60, weekendMinutes: 180 },
  }
}

type WeeklyMinutesInput = Pick<
  SettingsInput,
  'weekdayMinutes' | 'saturdayMinutes' | 'sundayMinutes'
>

export function weeklyMinutes(i: WeeklyMinutesInput): number {
  return 5 * i.weekdayMinutes + i.saturdayMinutes + i.sundayMinutes
}

/** Spec B1: under 300 weekly minutes shows a (non-blocking) warning. */
export function lowMinutesWarning(i: WeeklyMinutesInput): boolean {
  return weeklyMinutes(i) < 300
}

export const LOW_MINUTES_WARNING = 'Plan will cover fewer topics than the syllabus needs'

// ---------- topics (B2) ----------

export const topicInputSchema = z.object({
  section,
  group: text(1, 40, 'Enter a group'),
  name: text(1, 60, 'Enter a name'),
  estimateHours: numIn(0.5, 40).default(4),
})

export type TopicInput = z.output<typeof topicInputSchema>

/** True when another non-deleted topic in `section` already uses `name` (case-insensitive, trimmed). */
export function isDuplicateTopicName(
  topics: Pick<Topic, 'id' | 'section' | 'name' | 'deleted'>[],
  section: Section,
  name: string,
  excludeId?: string,
): boolean {
  const key = name.trim().toLowerCase()
  return topics.some(
    (t) =>
      !t.deleted &&
      t.id !== excludeId &&
      t.section === section &&
      t.name.trim().toLowerCase() === key,
  )
}

// ---------- sessions (B5) ----------

export function sessionInputSchema(ctx: { today: LocalDate; planStart: LocalDate }) {
  return z
    .object({
      date: localDate({
        max: { date: ctx.today, message: "Date can't be in the future" },
        min: { date: ctx.planStart, message: "Date can't be before your plan start" },
      }),
      section,
      topicId: z.string().nullable().default(null),
      type: z.enum(SESSION_TYPES, { error: 'Pick a type' }).default('Practice'),
      minutes: intIn(5, 600),
      attempted: intIn(0, 300).default(0),
      correct: intIn(0, 300).default(0),
      note,
    })
    .refine((s) => s.correct <= s.attempted, {
      message: "Correct can't be more than attempted",
      path: ['correct'],
    })
}

export type SessionInput = z.output<ReturnType<typeof sessionInputSchema>>

// ---------- mocks (B6) ----------

const mockSection = z
  .object({
    section,
    attempted: intIn(0, 100),
    correct: z
      .number({ error: 'Enter a number' })
      .int('Must be a whole number')
      .min(0, 'Must be at least 0'),
    wrong: z
      .number({ error: 'Enter a number' })
      .int('Must be a whole number')
      .min(0, 'Must be at least 0'),
    score: numIn(-100, 300),
  })
  .refine((s) => s.correct + s.wrong <= s.attempted, {
    message: "Correct + wrong can't exceed attempted",
    path: ['correct'],
  })

function hasAtMostTwoDecimals(v: number): boolean {
  const scaled = v * 100
  return Math.abs(scaled - Math.round(scaled)) < 1e-6
}

export function mockInputSchema(today: LocalDate) {
  return z.object({
    date: localDate({ max: { date: today, message: "Date can't be in the future" } }),
    name: text(1, 60, 'Enter a name'),
    kind: z.enum(['Full', 'Sectional'], { error: 'Pick a kind' }),
    sections: z
      .array(mockSection)
      .min(1, 'Add at least one section')
      .max(3, 'At most 3 sections')
      .refine((arr) => new Set(arr.map((s) => s.section)).size === arr.length, {
        message: 'Each section can appear only once',
      }),
    overallScore: numIn(-300, 900),
    percentile: numIn(0, 100)
      .refine(hasAtMostTwoDecimals, 'Use at most 2 decimals')
      .nullable()
      .default(null),
    note,
  })
}

export type MockInput = z.output<ReturnType<typeof mockInputSchema>>

// ---------- deadlines (B7) ----------

export function deadlineInputSchema(today: LocalDate) {
  return z.object({
    title: text(1, 80, 'Enter a title'),
    date: localDate({ min: { date: today, message: "Date can't be in the past" } }),
    linkedTopicIds: z.array(z.string()).default([]),
    targetStage: z.literal([0, 1, 2, 3, 4, 5], { error: 'Pick a stage' }).nullable().default(null),
  })
}

export type DeadlineInput = z.output<ReturnType<typeof deadlineInputSchema>>

// ---------- form helper ----------

/** Dotted path → first message, for inline form errors. Root-level issues use the key `_form`. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join('.') : '_form'
    if (!(key in out)) out[key] = issue.message
  }
  return out
}
