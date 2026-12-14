import { addDays } from './dates'
import { generatePlan } from './plan'
import type { PlanWeek, Settings, Topic } from './types'
import { defaultPhases } from './phases'
import { seedTopics } from './syllabus-seed'
import { sumBuckets } from './templates'

const NOW = '2026-12-14T00:00:00.000Z'
const planStart = '2026-12-14'
const examDate = '2027-11-28'
const phases = defaultPhases(planStart, examDate)
// seedTopics assigns random ids, so share one set across runs.
const SEED = seedTopics(NOW)

type PlanSettings = Pick<
  Settings,
  'weekdayMinutes' | 'saturdayMinutes' | 'sundayMinutes' | 'examDate' | 'planStart' | 'phases'
>

function settings(over: Partial<PlanSettings> = {}): PlanSettings {
  return {
    weekdayMinutes: 120,
    saturdayMinutes: 240,
    sundayMinutes: 240,
    examDate,
    planStart,
    phases,
    ...over,
  }
}

function run(over: Partial<PlanSettings> = {}, topics: Topic[] = SEED, extra = {}) {
  return generatePlan({
    settings: settings(over),
    topics,
    fromWeek: planStart,
    existingWeeks: [],
    now: NOW,
    ...extra,
  })
}

function packable(w: PlanWeek, section: 'QA' | 'DILR' | 'VARC'): number {
  return w.days.reduce((s, d) => s + (d.label === '' ? d.minutes[section] : 0), 0)
}

function mkTopic(over: Partial<Topic>): Topic {
  return {
    id: 't',
    createdAt: NOW,
    updatedAt: NOW,
    deleted: false,
    section: 'QA',
    group: 'g',
    name: 'n',
    estimateHours: 1,
    stage: 0,
    hidden: false,
    custom: false,
    packed: true,
    order: 1,
    ...over,
  }
}

describe('generatePlan', () => {
  it('A1: spans planStart week through exam week with 7 days and right phases', () => {
    const { weeks } = run()
    expect(weeks[0]!.weekStart).toBe('2026-12-14')
    expect(weeks[weeks.length - 1]!.weekStart).toBe('2027-11-22')
    expect(weeks).toHaveLength(50)
    for (const w of weeks) {
      expect(w.days).toHaveLength(7)
      expect(w.days[0]!.date).toBe(w.weekStart)
      expect(w.days[6]!.date).toBe(addDays(w.weekStart, 6))
    }
    expect(weeks.find((w) => w.weekStart === '2027-04-26')!.phaseId).toBe(1)
    expect(weeks.find((w) => w.weekStart === '2027-05-03')!.phaseId).toBe(2)
    expect(weeks.find((w) => w.weekStart === '2027-09-06')!.phaseId).toBe(3)
  })

  it('A3: phase 1 week bucket totals', () => {
    const w = run().weeks[0]!
    const tot = { QA: 0, DILR: 0, VARC: 0, Revision: 0 }
    for (const d of w.days)
      for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += d.minutes[k]
    expect(tot).toEqual({ QA: 405, DILR: 310, VARC: 245, Revision: 120 })
  })

  it('A4: saturdayMinutes 0 gives an empty Saturday everywhere', () => {
    for (const w of run({ saturdayMinutes: 0 }).weeks) {
      expect(sumBuckets(w.days[5]!.minutes)).toBe(0)
    }
  })

  it('records mock days in phase 3', () => {
    const w = run().weeks.find((x) => x.weekStart === '2027-09-06')!
    expect(w.mockDays.length).toBeGreaterThan(0)
  })

  it('A5: shrunk capacity reports phase 1 overflow and carries into phase 2', () => {
    const cfg = { weekdayMinutes: 15, saturdayMinutes: 0, sundayMinutes: 0 }
    const { weeks, overflow } = run(cfg)
    const p1 = overflow.find((o) => o.phaseId === 1)
    expect(p1).toBeDefined()
    expect(p1!.topicCount).toBeGreaterThan(0)
    expect(p1!.hours).toBeGreaterThan(0)
    const p2Minutes = weeks
      .filter((w) => w.phaseId === 2)
      .reduce((s, w) => s + w.assignments.reduce((a, x) => a + x.minutes, 0), 0)
    expect(p2Minutes).toBeGreaterThan(0)
  })

  it('zero capacity produces no assignments and no crash', () => {
    const { weeks } = run({ weekdayMinutes: 0, saturdayMinutes: 0, sundayMinutes: 0 })
    expect(weeks).toHaveLength(50)
    expect(weeks.every((w) => w.assignments.length === 0)).toBe(true)
  })

  it('a topic spanning two weeks is assigned in both and due only in the second', () => {
    // Weekday-only packable QA per week in phase 1 = 3 * 95 + 120 (Saturday) = 405.
    const t = mkTopic({ id: 'big', estimateHours: 10, order: 1 }) // 600 min
    const { weeks } = run({}, [t])
    const w0 = weeks[0]!
    const w1 = weeks[1]!
    expect(w0.assignments).toEqual([{ topicId: 'big', section: 'QA', minutes: 405 }])
    expect(w1.assignments).toEqual([{ topicId: 'big', section: 'QA', minutes: 195 }])
    expect(w0.dueTopicIds).toEqual([])
    expect(w1.dueTopicIds).toEqual(['big'])
    expect(weeks.slice(2).every((w) => w.assignments.length === 0)).toBe(true)
  })

  it('never packs hidden, deleted, or unpacked topics', () => {
    const topics = structuredClone(SEED)
    const rc = topics.find((t) => !t.packed)
    expect(rc).toBeDefined()
    const packedTopics = topics.filter((t) => t.packed).sort((a, b) => a.order - b.order)
    const hidden = packedTopics[0]!
    const deleted = packedTopics[1]!
    hidden.hidden = true
    deleted.deleted = true
    const banned = new Set([rc!.id, hidden.id, deleted.id])
    const { weeks } = run({}, topics)
    for (const w of weeks) for (const a of w.assignments) expect(banned.has(a.topicId)).toBe(false)
  })

  it('regeneration from a later week returns only weeks >= fromWeek and leaves input untouched', () => {
    const topics = SEED
    const existing = run({}, topics).weeks
    const snapshot = structuredClone(existing)
    const { weeks } = generatePlan({
      settings: settings(),
      topics,
      fromWeek: '2027-01-04',
      existingWeeks: existing,
      now: NOW,
    })
    expect(weeks[0]!.weekStart).toBe('2027-01-04')
    expect(weeks.every((w) => w.weekStart >= '2027-01-04')).toBe(true)
    expect(existing).toEqual(snapshot)
    // Same topics and unchanged earlier weeks: regeneration reproduces the original weeks.
    expect(weeks).toEqual(existing.filter((w) => w.weekStart >= '2027-01-04'))
  })

  it('packs never exceed the week packable minutes per section', () => {
    for (const w of run().weeks) {
      for (const s of ['QA', 'DILR', 'VARC'] as const) {
        const used = w.assignments.filter((a) => a.section === s).reduce((x, a) => x + a.minutes, 0)
        expect(used).toBeLessThanOrEqual(packable(w, s))
      }
      expect(new Set(w.assignments.map((a) => a.topicId)).size).toBe(w.assignments.length)
    }
  })

  it('skips an unstarted topic already at or above the phase target stage', () => {
    const done = mkTopic({ id: 'done', stage: 2, order: 1 })
    const todo = mkTopic({ id: 'todo', stage: 0, order: 2 })
    const { weeks } = run({}, [done, todo])
    const p1 = weeks.filter((w) => w.phaseId === 1)
    expect(p1.some((w) => w.assignments.some((a) => a.topicId === 'done'))).toBe(false)
    expect(p1[0]!.assignments[0]!.topicId).toBe('todo')
  })

  it('is deterministic with a fixed now', () => {
    expect(run({}, SEED)).toEqual(run({}, SEED))
  })
})
