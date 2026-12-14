import { addDays } from './dates'
import { generatePlan } from './plan'
import { defaultPhases } from './phases'
import { reflow } from './reflow'
import { seedTopics } from './syllabus-seed'
import type { Id, PlanWeek, Session, Settings, Topic } from './types'

const NOW = '2026-12-14T00:00:00.000Z'
const planStart = '2026-12-14'
const examDate = '2027-11-28'
const TODAY = '2026-12-28'
const phases = defaultPhases(planStart, examDate)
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

function fullPlan(over: Partial<PlanSettings> = {}, topics: Topic[] = SEED): PlanWeek[] {
  return generatePlan({
    settings: settings(over),
    topics,
    fromWeek: planStart,
    existingWeeks: [],
    now: NOW,
  }).weeks
}

function session(topicId: Id, minutes: number, over: Partial<Session> = {}): Session {
  return {
    id: `s-${topicId}-${minutes}`,
    createdAt: NOW,
    updatedAt: NOW,
    deleted: false,
    date: '2026-12-15',
    section: 'QA',
    topicId,
    type: 'Practice',
    minutes,
    attempted: 0,
    correct: 0,
    note: '',
    ...over,
  }
}

/** Stored plan after a reflow: ended weeks kept, weeks from the current one replaced. */
function merge(existing: PlanWeek[], weeks: PlanWeek[], today = TODAY): PlanWeek[] {
  const cur = addDays(today, 1 - (new Date(today + 'T00:00:00Z').getUTCDay() || 7))
  return [...existing.filter((w) => w.weekStart < cur), ...weeks]
}

function minutesFor(weeks: PlanWeek[], id: Id): number {
  return weeks.reduce(
    (s, w) => s + w.assignments.filter((a) => a.topicId === id).reduce((x, a) => x + a.minutes, 0),
    0,
  )
}

function firstWeek(weeks: PlanWeek[], id: Id): string | undefined {
  return weeks.find((w) => w.assignments.some((a) => a.topicId === id))?.weekStart
}

const input = (over: Partial<Parameters<typeof reflow>[0]> = {}) => ({
  settings: settings(),
  topics: SEED,
  sessions: [] as Session[],
  existingWeeks: fullPlan(),
  today: TODAY,
  now: NOW,
  ...over,
})

describe('reflow', () => {
  it('A6: a due topic still below target is placed first in the current week with reduced time', () => {
    const base = fullPlan()
    const dueId = base[0]!.dueTopicIds.find(
      (id) => SEED.find((t) => t.id === id)!.section === 'QA',
    )!
    const est = SEED.find((t) => t.id === dueId)!.estimateHours
    const topics = SEED.map((t) => (t.id === dueId ? { ...t, stage: 1 as const } : t))
    const r = reflow(input({ topics, sessions: [session(dueId, 60)], existingWeeks: base }))
    const cur = r.weeks[0]!
    expect(cur.weekStart).toBe(TODAY)
    const idx = cur.assignments.findIndex((a) => a.topicId === dueId)
    expect(idx).toBeGreaterThanOrEqual(0)
    expect(minutesFor(r.weeks, dueId)).toBe(Math.max(30, est * 60 - 60))
    // Every QA assignment before it is also a carried topic; no new topic jumps ahead.
    const endedIds = new Set(
      base.filter((w) => w.weekStart < TODAY).flatMap((w) => w.assignments.map((a) => a.topicId)),
    )
    for (const a of cur.assignments.slice(0, idx).filter((x) => x.section === 'QA')) {
      expect(endedIds.has(a.topicId)).toBe(true)
    }
    expect(r.summary.movedTopicCount).toBeGreaterThan(0)
    expect(r.summary.text).toMatch(/\d/)
  })

  it('A7: running twice with no new data is idempotent', () => {
    const base = fullPlan()
    const dueId = base[0]!.dueTopicIds[0]!
    const sessions = [session(dueId, 60)]
    const r1 = reflow(input({ sessions, existingWeeks: base }))
    const r2 = reflow(input({ sessions, existingWeeks: merge(base, r1.weeks) }))
    expect(r2.weeks).toEqual(r1.weeks)
    expect(r2.summary).toEqual(r1.summary)
    expect(r2.overflow).toEqual(r1.overflow)
    expect(r2.atRiskPhases).toEqual(r1.atRiskPhases)
  })

  it('A8: overflow marks phase 1 at risk without moving phase dates', () => {
    const cfg = { weekdayMinutes: 15, saturdayMinutes: 0, sundayMinutes: 0 }
    const phasesBefore = structuredClone(phases)
    const s = settings(cfg)
    const r = reflow(input({ settings: s, existingWeeks: fullPlan(cfg) }))
    expect(r.atRiskPhases).toContain(1)
    expect(r.overflow.find((o) => o.phaseId === 1)!.topicCount).toBeGreaterThan(0)
    expect(s.phases).toEqual(phasesBefore)
    expect(r.weeks.filter((w) => w.phaseId === 2).some((w) => w.assignments.length > 0)).toBe(true)
  })

  it('A9: a future topic that reached target is removed and later topics move forward', () => {
    const cfg = {}
    const base = reflow(input({ existingWeeks: fullPlan(cfg) }))
    const ended = new Set(
      fullPlan()
        .filter((w) => w.weekStart < TODAY)
        .flatMap((w) => w.assignments.map((a) => a.topicId)),
    )
    const qa = SEED.filter((t) => t.packed && t.section === 'QA' && !ended.has(t.id)).sort(
      (a, b) => a.order - b.order,
    )
    const withWeek = qa.filter((t) => firstWeek(base.weeks, t.id) !== undefined)
    const done = withWeek.slice(2, 8)
    const doneIds = new Set(done.map((t) => t.id))
    const later = withWeek.filter(
      (t) => !doneIds.has(t.id) && t.order > done[done.length - 1]!.order,
    )
    const y = later.find((t) => firstWeek(base.weeks, t.id)! > firstWeek(base.weeks, done[0]!.id)!)!
    const topics = SEED.map((t) => (doneIds.has(t.id) ? { ...t, stage: 2 as const } : t))
    const r = reflow(input({ topics, existingWeeks: fullPlan(cfg) }))
    // Stage 2 meets Phase 1's target; the topic only returns in Phase 2 (target 3).
    const phase1 = r.weeks.filter((w) => w.phaseId === 1)
    for (const t of done) expect(minutesFor(phase1, t.id)).toBe(0)
    expect(firstWeek(r.weeks, y.id)! < firstWeek(base.weeks, y.id)!).toBe(true)
  })

  it('gives 30 minutes when logged time exceeds the estimate', () => {
    const base = fullPlan()
    const dueId = base[0]!.dueTopicIds[0]!
    const est = SEED.find((t) => t.id === dueId)!.estimateHours
    const r = reflow(input({ sessions: [session(dueId, est * 60 + 500)], existingWeeks: base }))
    expect(minutesFor(r.weeks, dueId)).toBe(30)
  })

  it('ignores deleted sessions when computing remaining time', () => {
    const base = fullPlan()
    const dueId = base[0]!.dueTopicIds[0]!
    const est = SEED.find((t) => t.id === dueId)!.estimateHours
    const r = reflow(
      input({ sessions: [session(dueId, 60, { deleted: true })], existingWeeks: base }),
    )
    expect(minutesFor(r.weeks, dueId)).toBe(est * 60)
  })

  it('never returns or alters ended weeks', () => {
    const base = fullPlan()
    const snapshot = structuredClone(base)
    const r = reflow(input({ existingWeeks: base }))
    expect(r.weeks.every((w) => w.weekStart >= TODAY)).toBe(true)
    expect(base).toEqual(snapshot)
  })

  it('does not carry hidden topics', () => {
    const base = fullPlan()
    const dueId = base[0]!.dueTopicIds[0]!
    const topics = SEED.map((t) => (t.id === dueId ? { ...t, hidden: true } : t))
    const r = reflow(input({ topics, existingWeeks: base }))
    expect(minutesFor(r.weeks, dueId)).toBe(0)
    const all = reflow(input({ existingWeeks: base }))
    expect(r.summary.movedTopicCount).toBe(all.summary.movedTopicCount - 1)
  })

  it('reports nothing to move when nothing is carried', () => {
    // Today in the first week: no ended weeks.
    const today = planStart
    const r = reflow(input({ today, existingWeeks: [] }))
    expect(r.summary).toEqual({
      movedTopicCount: 0,
      weeksAffected: 0,
      text: 'No topics to move; plan on track.',
    })
    expect(r.weeks).toEqual(fullPlan())

    // Ended weeks exist but every assigned topic reached target.
    const topics = SEED.map((t) => ({ ...t, stage: 2 as const }))
    const r2 = reflow(input({ topics }))
    expect(r2.summary.text).toBe('No topics to move; plan on track.')
  })

  it('summary text contains counts', () => {
    const r = reflow(input())
    expect(r.summary.movedTopicCount).toBeGreaterThan(0)
    expect(r.summary.text).toContain(String(r.summary.movedTopicCount))
    expect(r.summary.weeksAffected).toBeGreaterThan(0)
  })
})
