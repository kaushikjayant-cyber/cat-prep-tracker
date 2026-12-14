import { describe, expect, it } from 'vitest'
import { deadlineStatus } from './deadlines'
import type { PhaseOverflow } from './plan'
import type { Deadline, MinutesByBucket, Phase, PlanWeek, Section, Stage, Topic } from './types'

const NOW = '2026-12-14T00:00:00.000Z'
const TODAY = '2026-12-14' // a Monday

function topic(id: string, over: Partial<Topic> = {}): Topic {
  return {
    id,
    createdAt: NOW,
    updatedAt: NOW,
    deleted: false,
    section: 'QA',
    group: 'g',
    name: id,
    estimateHours: 2,
    stage: 0,
    hidden: false,
    custom: false,
    packed: true,
    order: 1,
    ...over,
  }
}

function deadline(over: Partial<Deadline> = {}): Deadline {
  return {
    id: 'd1',
    createdAt: NOW,
    updatedAt: NOW,
    deleted: false,
    title: 'Deadline',
    date: '2026-12-20',
    kind: 'custom',
    phaseId: null,
    linkedTopicIds: [],
    targetStage: null,
    ...over,
  }
}

const zero: MinutesByBucket = { QA: 0, DILR: 0, VARC: 0, Revision: 0 }

/** One week starting TODAY with the given per-day minutes for one section. */
function week(
  section: Section,
  minutesPerDay: number,
  phaseId: 1 | 2 | 3 = 1,
  ids: string[] = [],
): PlanWeek {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-12-${String(14 + i).padStart(2, '0')}`,
    minutes: { ...zero, [section]: minutesPerDay },
    label: '',
  }))
  return {
    weekStart: TODAY,
    phaseId,
    days,
    assignments: ids.map((topicId) => ({ topicId, section, minutes: 60 })),
    dueTopicIds: [],
    mockDays: [],
    updatedAt: NOW,
  }
}

const phases: Phase[] = [
  { id: 1, name: 'Foundation', from: '2026-12-14', to: '2026-12-31', targetStage: 2 as Stage },
  { id: 2, name: 'Practice', from: '2027-01-01', to: '2027-02-28', targetStage: 3 as Stage },
]

const base = { today: TODAY, overflow: [] as PhaseOverflow[], phases }

describe('deadlineStatus: custom deadlines', () => {
  it('A31: At risk when linked topics need more hours than planned minutes', () => {
    // 2 topics x 5 h = 10 h = 600 min; 7 days x 60 = 420 min planned through the 20th.
    const topics = [topic('a', { estimateHours: 5 }), topic('b', { estimateHours: 5 })]
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['a', 'b'], targetStage: 2 }),
      topics,
      plan: [week('QA', 60)],
    })
    expect(r.status).toBe('At risk')
    expect(r.detail).toBe('10.0 h of work left, 7.0 h planned')
  })

  it('On track when enough minutes are planned', () => {
    const topics = [topic('a', { estimateHours: 2 }), topic('b', { estimateHours: 2 })]
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['a', 'b'], targetStage: 2 }),
      topics,
      plan: [week('QA', 60)],
    })
    expect(r.status).toBe('On track')
    expect(r.detail).toMatch(/2 topics left/)
    expect(r.detail).toMatch(/6 days to go/)
  })

  it('only counts planned minutes in the topics sections and up to the deadline date', () => {
    const topics = [topic('a', { estimateHours: 3, section: 'DILR' })]
    // QA minutes are irrelevant; DILR 30/day x 7 days = 210 min > 180 needed
    const plan = [week('DILR', 30)]
    plan[0]!.days.forEach((d) => (d.minutes.QA = 500))
    const ok = deadlineStatus({
      ...base,
      deadline: deadline({ date: '2026-12-20', linkedTopicIds: ['a'], targetStage: 2 }),
      topics,
      plan,
    })
    expect(ok.status).toBe('On track')
    // Deadline on the 17th: only 4 days x 30 = 120 min < 180
    const tight = deadlineStatus({
      ...base,
      deadline: deadline({ date: '2026-12-17', linkedTopicIds: ['a'], targetStage: 2 }),
      topics,
      plan,
    })
    expect(tight.status).toBe('At risk')
  })

  it('topics already at target do not count toward remaining hours', () => {
    const topics = [topic('a', { estimateHours: 50, stage: 2 }), topic('b', { estimateHours: 1 })]
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['a', 'b'], targetStage: 2 }),
      topics,
      plan: [week('QA', 60)],
    })
    expect(r.status).toBe('On track')
    expect(r.detail).toMatch(/1 topic left/)
  })

  it('Done when all linked topics are at or above target', () => {
    const topics = [topic('a', { stage: 2 }), topic('b', { stage: 4 })]
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['a', 'b'], targetStage: 2 }),
      topics,
      plan: [],
    })
    expect(r.status).toBe('Done')
  })

  it('Done beats Missed when the date has passed but topics are at target', () => {
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ date: '2026-12-10', linkedTopicIds: ['a'], targetStage: 1 }),
      topics: [topic('a', { stage: 1 })],
      plan: [],
    })
    expect(r.status).toBe('Done')
  })

  it('A32: Missed when the date passed and not done, detail says days ago', () => {
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ date: '2026-12-11', linkedTopicIds: ['a'], targetStage: 2 }),
      topics: [topic('a')],
      plan: [week('QA', 600)],
    })
    expect(r.status).toBe('Missed')
    expect(r.detail).toContain('3 days ago')
    expect(r.daysLeft).toBe(-3)
  })

  it('a deadline dated today is not Missed', () => {
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ date: TODAY, linkedTopicIds: ['a'], targetStage: 2 }),
      topics: [topic('a', { estimateHours: 0.5 })],
      plan: [week('QA', 60)],
    })
    expect(r.status).not.toBe('Missed')
    expect(r.status).toBe('On track')
    expect(r.daysLeft).toBe(0)
    expect(r.detail).toMatch(/today/)
  })

  it('no linked topics: On track, never Done', () => {
    const none = deadlineStatus({ ...base, deadline: deadline(), topics: [topic('a')], plan: [] })
    expect(none.status).toBe('On track')
    const withTarget = deadlineStatus({
      ...base,
      deadline: deadline({ targetStage: 2 }),
      topics: [],
      plan: [],
    })
    expect(withTarget.status).toBe('On track')
  })

  it('hidden and deleted linked topics are ignored', () => {
    const topics = [
      topic('a', { stage: 2 }),
      topic('hid', { hidden: true, stage: 0, estimateHours: 99 }),
      topic('del', { deleted: true, stage: 0, estimateHours: 99 }),
    ]
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['a', 'hid', 'del'], targetStage: 2 }),
      topics,
      plan: [],
    })
    expect(r.status).toBe('Done')
  })

  it('only hidden/deleted linked topics resolves to no linked topics (On track)', () => {
    const r = deadlineStatus({
      ...base,
      deadline: deadline({ linkedTopicIds: ['hid'], targetStage: 2 }),
      topics: [topic('hid', { hidden: true })],
      plan: [],
    })
    expect(r.status).toBe('On track')
  })
})

describe('deadlineStatus: phase deadlines', () => {
  const phaseDeadline = deadline({
    kind: 'phase',
    phaseId: 1,
    date: '2026-12-31',
    title: 'Phase 1',
  })

  it('A5/A8: At risk when the phase is in overflow, with exact detail', () => {
    const r = deadlineStatus({
      ...base,
      deadline: phaseDeadline,
      topics: [topic('a')],
      plan: [week('QA', 60, 1, ['a'])],
      overflow: [{ phaseId: 1, topicCount: 3, hours: 6.5 }],
    })
    expect(r.status).toBe('At risk')
    expect(r.detail).toBe('3 topics / 6.5 hours over capacity')
  })

  it('formats whole hours with one decimal', () => {
    const r = deadlineStatus({
      ...base,
      deadline: phaseDeadline,
      topics: [topic('a')],
      plan: [week('QA', 60, 1, ['a'])],
      overflow: [{ phaseId: 1, topicCount: 2, hours: 4 }],
    })
    expect(r.detail).toBe('2 topics / 4.0 hours over capacity')
  })

  it('overflow in another phase does not affect this one', () => {
    const r = deadlineStatus({
      ...base,
      deadline: phaseDeadline,
      topics: [topic('a')],
      plan: [week('QA', 60, 1, ['a'])],
      overflow: [{ phaseId: 2, topicCount: 3, hours: 6 }],
    })
    expect(r.status).toBe('On track')
  })

  it('On track without overflow, counting packed topics assigned in the phase', () => {
    const topics = [
      topic('a'),
      topic('b', { stage: 2 }),
      topic('habit', { packed: false }),
      topic('hid', { hidden: true }),
      topic('other'), // assigned only in phase 2
    ]
    const plan = [
      week('QA', 60, 1, ['a', 'b', 'habit', 'hid']),
      { ...week('QA', 60, 2, ['other']), weekStart: '2026-12-21' },
    ]
    const r = deadlineStatus({ ...base, deadline: phaseDeadline, topics, plan })
    expect(r.status).toBe('On track')
    expect(r.detail).toBe('1 topic left, 17 days to go')
    expect(r.daysLeft).toBe(17)
  })

  it('Done when every assigned topic reaches the phase target stage', () => {
    const topics = [topic('a', { stage: 2 }), topic('b', { stage: 3 })]
    const r = deadlineStatus({
      ...base,
      deadline: phaseDeadline,
      topics,
      plan: [week('QA', 60, 1, ['a', 'b'])],
    })
    expect(r.status).toBe('Done')
  })

  it('Missed when the phase end passed with topics below target', () => {
    const r = deadlineStatus({
      ...base,
      today: '2027-01-05',
      deadline: phaseDeadline,
      topics: [topic('a', { stage: 1 })],
      plan: [week('QA', 60, 1, ['a'])],
    })
    expect(r.status).toBe('Missed')
    expect(r.detail).toContain('5 days ago')
  })
})

describe('deadlineStatus: exam deadlines', () => {
  const exam = deadline({ kind: 'exam', date: '2027-11-28', title: 'Exam' })

  it('is never Done, On track before the date', () => {
    const r = deadlineStatus({
      ...base,
      deadline: exam,
      topics: [topic('a', { stage: 5 })],
      plan: [],
    })
    expect(r.status).toBe('On track')
    expect(r.daysLeft).toBe(349)
    expect(r.detail).toMatch(/349 days to go/)
  })

  it('is Missed after the date', () => {
    const r = deadlineStatus({ ...base, today: '2027-11-30', deadline: exam, topics: [], plan: [] })
    expect(r.status).toBe('Missed')
    expect(r.daysLeft).toBe(-2)
  })

  it('on the day itself is On track', () => {
    const r = deadlineStatus({ ...base, today: '2027-11-28', deadline: exam, topics: [], plan: [] })
    expect(r.status).toBe('On track')
    expect(r.daysLeft).toBe(0)
  })
})
