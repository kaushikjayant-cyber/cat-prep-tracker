/**
 * Backup file format v1 (spec B13, plan T13). Pure: imports only zod and domain modules.
 * The schema mirrors types.ts; a compile-time check below fails typecheck on drift.
 */
import { z } from 'zod'
import { SECTIONS, SESSION_TYPES, PLAN_BUCKETS } from './types'
import type {
  Deadline,
  IsoTime,
  Mock,
  PlanWeek,
  Session,
  Settings,
  StageEvent,
  Topic,
} from './types'

export const BACKUP_SCHEMA_VERSION = 1
export const BACKUP_APP = 'cat-tracker'

export interface BackupData {
  settings: Settings[]
  topics: Topic[]
  stageEvents: StageEvent[]
  sessions: Session[]
  mocks: Mock[]
  deadlines: Deadline[]
  planWeeks: PlanWeek[]
}

export interface BackupFile {
  app: typeof BACKUP_APP
  schemaVersion: typeof BACKUP_SCHEMA_VERSION
  exportedAt: IsoTime
  data: BackupData
}

// ---------- building blocks ----------

const id = z.string().min(1)
const isoTime = z.string().min(1)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a date like 2026-12-14')
const int = (min: number, max: number) => z.number().int().min(min).max(max)
const nonNegInt = z.number().int().min(0)

const stage = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
])
const phaseId = z.union([z.literal(1), z.literal(2), z.literal(3)])
const section = z.enum(SECTIONS)

const baseRecord = {
  id,
  createdAt: isoTime,
  updatedAt: isoTime,
  deleted: z.boolean(),
}

const phase = z.object({
  id: phaseId,
  name: z.string(),
  from: date,
  to: date,
  targetStage: stage,
})

const settings = z.object({
  ...baseRecord,
  examDate: date,
  planStart: date,
  weekdayMinutes: int(0, 960),
  saturdayMinutes: int(0, 960),
  sundayMinutes: int(0, 960),
  weekdaySlot: z.string(),
  weekendSlot: z.string(),
  phases: z.array(phase),
  streak: z.object({ weekdayMinutes: int(0, 960), weekendMinutes: int(0, 960) }),
})

const topic = z.object({
  ...baseRecord,
  section,
  group: z.string(),
  name: z.string(),
  estimateHours: z.number().min(0),
  stage,
  hidden: z.boolean(),
  custom: z.boolean(),
  packed: z.boolean(),
  order: z.number(),
})

const stageEvent = z.object({
  ...baseRecord,
  topicId: id,
  from: stage,
  to: stage,
  at: isoTime,
  date,
})

const session = z.object({
  ...baseRecord,
  date,
  section,
  topicId: id.nullable(),
  type: z.enum(SESSION_TYPES),
  minutes: int(0, 960),
  attempted: nonNegInt,
  correct: nonNegInt,
  note: z.string(),
})

const mockSection = z.object({
  section,
  attempted: nonNegInt,
  correct: nonNegInt,
  wrong: nonNegInt,
  score: z.number(),
})

const mock = z.object({
  ...baseRecord,
  date,
  name: z.string(),
  kind: z.enum(['Full', 'Sectional']),
  sections: z.array(mockSection),
  overallScore: z.number(),
  percentile: z.number().min(0).max(100).nullable(),
  note: z.string(),
})

const deadline = z.object({
  ...baseRecord,
  title: z.string(),
  date,
  kind: z.enum(['phase', 'exam', 'custom']),
  phaseId: phaseId.nullable(),
  linkedTopicIds: z.array(id),
  targetStage: stage.nullable(),
})

const minutesByBucket = z.object(
  Object.fromEntries(PLAN_BUCKETS.map((b) => [b, nonNegInt])) as Record<
    (typeof PLAN_BUCKETS)[number],
    typeof nonNegInt
  >,
)

const planWeek = z.object({
  weekStart: date,
  phaseId,
  days: z.array(z.object({ date, minutes: minutesByBucket, label: z.string() })),
  assignments: z.array(z.object({ topicId: id, section, minutes: nonNegInt })),
  dueTopicIds: z.array(id),
  mockDays: z.array(date),
  updatedAt: isoTime,
})

export const backupV1Schema = z.object({
  app: z.literal(BACKUP_APP),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: isoTime,
  data: z.object({
    settings: z.array(settings),
    topics: z.array(topic),
    stageEvents: z.array(stageEvent),
    sessions: z.array(session),
    mocks: z.array(mock),
    deadlines: z.array(deadline),
    planWeeks: z.array(planWeek),
  }),
})

// Compile-time drift check: the parsed shape must be assignable to the app's types.
type _Parsed = z.output<typeof backupV1Schema>
export type _SchemaMatchesTypes = _Parsed extends BackupFile ? true : never
const _check: _SchemaMatchesTypes = true
void _check

// ---------- API ----------

export function buildBackup(data: BackupData, now: IsoTime = new Date().toISOString()): BackupFile {
  return { app: BACKUP_APP, schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: now, data }
}

export type ParseResult =
  | { ok: true; data: BackupData; counts: Record<string, number>; exportedAt: string }
  | { ok: false; reason: string }

const fail = (reason: string): ParseResult => ({ ok: false, reason })

export function parseBackup(json: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return fail('This file is not valid JSON')
  }
  const notBackup = fail('This is not a CAT Tracker backup')
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return notBackup
  const obj = raw as Record<string, unknown>
  if (obj.app !== BACKUP_APP) return notBackup
  const v = obj.schemaVersion
  if (typeof v !== 'number' || !Number.isInteger(v)) return notBackup
  if (v > BACKUP_SCHEMA_VERSION) {
    return fail(
      `This backup is from a newer version of the app (version ${v}). Update the app and try again.`,
    )
  }
  if (v < 1) return notBackup

  const res = backupV1Schema.safeParse(raw)
  if (!res.success) {
    const issue = res.error.issues[0]
    const path = issue?.path.join('.') || '(root)'
    return fail(`Invalid data at ${path}: ${issue?.message ?? 'invalid'}`)
  }
  const { data, exportedAt } = res.data
  const counts: Record<string, number> = {}
  for (const [k, rows] of Object.entries(data)) counts[k] = rows.length
  return { ok: true, data, counts, exportedAt }
}
