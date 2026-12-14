/**
 * Domain data model (spec C8, plan T2). SIGN-OFF GATE: Phase 2 mirrors these
 * shapes to Postgres, so changes after approval must be additive only.
 *
 * Conventions:
 * - `LocalDate` is a calendar day in the device's time zone, formatted `YYYY-MM-DD` (spec C7).
 * - `IsoTime` is a full ISO-8601 timestamp (`new Date().toISOString()`).
 * - Every stored record extends `BaseRecord`. Deletes are soft (`deleted: true`).
 */

export type LocalDate = string
export type IsoTime = string
export type Id = string

export interface BaseRecord {
  id: Id
  createdAt: IsoTime
  updatedAt: IsoTime
  deleted: boolean
}

/** Real exam sections. Sessions, topics and mocks use only these. */
export const SECTIONS = ['VARC', 'DILR', 'QA'] as const
export type Section = (typeof SECTIONS)[number]

/** Planning buckets: the three sections plus Revision (planning only, spec "Domain terms"). */
export const PLAN_BUCKETS = ['QA', 'DILR', 'VARC', 'Revision'] as const
export type PlanBucket = (typeof PLAN_BUCKETS)[number]
export type MinutesByBucket = Record<PlanBucket, number>

/** 0 Not started … 5 Mastered. */
export const STAGES = [
  'Not started',
  'Learned',
  'Practised',
  'Tested',
  'Revised',
  'Mastered',
] as const
export type Stage = 0 | 1 | 2 | 3 | 4 | 5

/** 1 = Monday … 7 = Sunday (spec C7: weeks run Monday to Sunday). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export type PhaseId = 1 | 2 | 3

export interface Phase {
  id: PhaseId
  name: string
  from: LocalDate
  /** Inclusive. */
  to: LocalDate
  targetStage: Stage
}

export interface StreakThresholds {
  weekdayMinutes: number
  weekendMinutes: number
}

/** Singleton record (id = 'settings'). */
export interface Settings extends BaseRecord {
  examDate: LocalDate
  /** Always a Monday. */
  planStart: LocalDate
  weekdayMinutes: number
  saturdayMinutes: number
  sundayMinutes: number
  /** `HH:MM`, 24 h. */
  weekdaySlot: string
  weekendSlot: string
  phases: Phase[]
  streak: StreakThresholds
}

export interface Topic extends BaseRecord {
  section: Section
  group: string
  name: string
  /** Hours to reach Practised. */
  estimateHours: number
  stage: Stage
  hidden: boolean
  custom: boolean
  /** False for daily habits (Reading Comprehension) that the plan doesn't pack. */
  packed: boolean
  /** Position in syllabus order; plan packs topics in ascending order. */
  order: number
}

export interface StageEvent extends BaseRecord {
  topicId: Id
  from: Stage
  to: Stage
  at: IsoTime
  /** Local day of `at`, for weekly scoring. */
  date: LocalDate
}

export const SESSION_TYPES = ['Concept', 'Practice', 'Sectional', 'Revision'] as const
export type SessionType = (typeof SESSION_TYPES)[number]

export interface Session extends BaseRecord {
  date: LocalDate
  section: Section
  topicId: Id | null
  type: SessionType
  minutes: number
  attempted: number
  correct: number
  note: string
}

export interface MockSection {
  section: Section
  attempted: number
  correct: number
  wrong: number
  score: number
}

export interface Mock extends BaseRecord {
  date: LocalDate
  name: string
  kind: 'Full' | 'Sectional'
  sections: MockSection[]
  overallScore: number
  percentile: number | null
  note: string
}

export interface Deadline extends BaseRecord {
  title: string
  date: LocalDate
  kind: 'phase' | 'exam' | 'custom'
  /** For kind 'phase'. */
  phaseId: PhaseId | null
  linkedTopicIds: Id[]
  targetStage: Stage | null
}

export interface PlanDay {
  date: LocalDate
  minutes: MinutesByBucket
  /** What this day is for, e.g. "Full mock + analysis". Empty for regular study days. */
  label: string
}

export interface PlanAssignment {
  topicId: Id
  section: Section
  minutes: number
}

/** One plan week; key = weekStart (a Monday). Not a BaseRecord: regenerated, not edited. */
export interface PlanWeek {
  weekStart: LocalDate
  phaseId: PhaseId
  days: PlanDay[]
  assignments: PlanAssignment[]
  /** Topics whose last chunk is scheduled this week: the week's planned stage moves. */
  dueTopicIds: Id[]
  mockDays: LocalDate[]
  updatedAt: IsoTime
}

export type Verdict = 'Ahead' | 'Behind' | 'Level' | 'Baseline'

export interface ScoreBreakdown {
  weekStart: LocalDate
  throughDay: Weekday
  /** null = component excluded (no basis), weights rescaled. */
  effort: number | null
  coverage: number | null
  results: number | null
  weights: { effort: number; coverage: number; results: number }
  score: number
  raw: {
    minutesLogged: number
    minutesPlanned: number
    netStageMoves: number
    plannedStageMoves: number
    attempted: number
    correct: number
    accuracy: number | null
    mocks: number
    avgPercentile: number | null
  }
}

export type BannerKind = 'deadline' | 'streak' | 'best' | 'reflow' | 'verdict' | 'backup'

export interface Banner {
  kind: BannerKind
  tone: 'info' | 'good' | 'warn'
  text: string
}

/** Key/value store for app bookkeeping (lastReflowWeek, lastBackupAt, …). */
export interface MetaEntry {
  key: string
  value: unknown
}
