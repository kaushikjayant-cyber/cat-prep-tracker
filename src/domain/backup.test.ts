import { BACKUP_SCHEMA_VERSION, buildBackup, parseBackup, type BackupData } from './backup'
import { baseRecord } from './ids'
import type { Deadline, Mock, PlanWeek, Session, Settings, StageEvent, Topic } from './types'

const AT = '2026-12-14T08:00:00.000Z'
const base = (id: string) => baseRecord(id, AT)

const settings: Settings = {
  ...base('settings'),
  examDate: '2027-11-28',
  planStart: '2026-12-14',
  weekdayMinutes: 90,
  saturdayMinutes: 240,
  sundayMinutes: 240,
  weekdaySlot: '06:00',
  weekendSlot: '09:00',
  phases: [
    { id: 1, name: 'Foundation', from: '2026-12-14', to: '2027-04-30', targetStage: 2 },
    { id: 2, name: 'Build', from: '2027-05-01', to: '2027-08-31', targetStage: 3 },
  ],
  streak: { weekdayMinutes: 45, weekendMinutes: 90 },
}
const topic: Topic = {
  ...base('t1'),
  section: 'QA',
  group: 'Arithmetic',
  name: 'Percentages',
  estimateHours: 6.5,
  stage: 1,
  hidden: false,
  custom: false,
  packed: true,
  order: 10,
}
const stageEvent: StageEvent = {
  ...base('e1'),
  topicId: 't1',
  from: 0,
  to: 1,
  at: AT,
  date: '2026-12-14',
}
const session: Session = {
  ...base('s1'),
  date: '2026-12-14',
  section: 'QA',
  topicId: 't1',
  type: 'Practice',
  minutes: 45,
  attempted: 10,
  correct: 7,
  note: 'ok',
}
const mock: Mock = {
  ...base('m1'),
  date: '2026-12-20',
  name: 'Mock 1',
  kind: 'Full',
  sections: [{ section: 'VARC', attempted: 20, correct: 12, wrong: 8, score: 28 }],
  overallScore: 80,
  percentile: 72.5,
  note: '',
}
const deadline: Deadline = {
  ...base('d1'),
  title: 'Phase 1',
  date: '2027-04-30',
  kind: 'phase',
  phaseId: 1,
  linkedTopicIds: ['t1'],
  targetStage: 2,
}
const planWeek: PlanWeek = {
  weekStart: '2026-12-14',
  phaseId: 1,
  days: [{ date: '2026-12-14', minutes: { QA: 60, DILR: 30, VARC: 0, Revision: 0 }, label: '' }],
  assignments: [{ topicId: 't1', section: 'QA', minutes: 60 }],
  dueTopicIds: ['t1'],
  mockDays: [],
  updatedAt: AT,
}

const full = (): BackupData => ({
  settings: [settings],
  topics: [topic],
  stageEvents: [stageEvent],
  sessions: [session],
  mocks: [mock],
  deadlines: [deadline],
  planWeeks: [planWeek],
})
const empty = (): BackupData => ({
  settings: [],
  topics: [],
  stageEvents: [],
  sessions: [],
  mocks: [],
  deadlines: [],
  planWeeks: [],
})

const parseObj = (o: unknown) => parseBackup(JSON.stringify(o))
const fileOf = (data: unknown, extra: object = {}) => ({
  app: 'cat-tracker',
  schemaVersion: 1,
  exportedAt: AT,
  ...extra,
  data,
})

describe('backup', () => {
  it('A34: round trip build -> JSON -> parse returns equal data', () => {
    const file = buildBackup(full(), AT)
    expect(file.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    const r = parseBackup(JSON.stringify(file))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.data).toEqual(full())
      expect(r.exportedAt).toBe(AT)
    }
  })

  it('counts rows per table', () => {
    const d = full()
    d.sessions.push({ ...session, id: 's2' })
    const r = parseObj(buildBackup(d, AT))
    expect(r.ok && r.counts).toEqual({
      settings: 1,
      topics: 1,
      stageEvents: 1,
      sessions: 2,
      mocks: 1,
      deadlines: 1,
      planWeeks: 1,
    })
  })

  it('accepts empty tables and null percentile', () => {
    expect(parseObj(buildBackup(empty(), AT)).ok).toBe(true)
    const d = full()
    d.mocks[0] = { ...mock, percentile: null }
    expect(parseObj(buildBackup(d, AT)).ok).toBe(true)
  })

  it('A35: rejects a newer schemaVersion with the exact reason', () => {
    const r = parseObj({ ...buildBackup(empty(), AT), schemaVersion: 2 })
    expect(r).toEqual({
      ok: false,
      reason:
        'This backup is from a newer version of the app (version 2). Update the app and try again.',
    })
  })

  it('rejects a missing required field with a path', () => {
    const d = full()
    const { minutes: _m, ...bad } = session
    void _m
    const r = parseObj(fileOf({ ...d, sessions: [bad] }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/^Invalid data at data\.sessions\.0\.minutes: /)
  })

  it('rejects out-of-range stage', () => {
    const d = full()
    const r = parseObj(fileOf({ ...d, topics: [{ ...topic, stage: 7 }] }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('data.topics.0.stage')
  })

  it('rejects percentile 101', () => {
    const d = full()
    const r = parseObj(fileOf({ ...d, mocks: [{ ...mock, percentile: 101 }] }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('data.mocks.0.percentile')
  })

  it('rejects a malformed date', () => {
    const d = full()
    const r = parseObj(fileOf({ ...d, sessions: [{ ...session, date: '14/12/2026' }] }))
    expect(r.ok).toBe(false)
  })

  it('rejects the wrong app name', () => {
    expect(parseObj({ ...buildBackup(empty(), AT), app: 'other' })).toEqual({
      ok: false,
      reason: 'This is not a CAT Tracker backup',
    })
  })

  it('rejects missing or non-integer schemaVersion as not a backup', () => {
    const reason = 'This is not a CAT Tracker backup'
    expect(parseObj({ app: 'cat-tracker', exportedAt: AT, data: empty() })).toEqual({
      ok: false,
      reason,
    })
    expect(parseObj({ ...buildBackup(empty(), AT), schemaVersion: 1.5 })).toEqual({
      ok: false,
      reason,
    })
    expect(parseObj({ ...buildBackup(empty(), AT), schemaVersion: '1' })).toEqual({
      ok: false,
      reason,
    })
  })

  it('rejects invalid JSON and non-object JSON', () => {
    expect(parseBackup('{nope')).toEqual({ ok: false, reason: 'This file is not valid JSON' })
    expect(parseBackup('[]')).toEqual({ ok: false, reason: 'This is not a CAT Tracker backup' })
    expect(parseBackup('null').ok).toBe(false)
  })
})
