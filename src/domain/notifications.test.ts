import { describe, expect, it } from 'vitest'
import {
  decideNotifications,
  isQuiet,
  localParts,
  type NotificationInput,
  type NotificationType,
} from './notifications'

// 2026-12-14 is a Monday; 16 is Wednesday; 20 is Sunday.
const base: NotificationInput = {
  nowIso: '2026-12-14T12:00:00Z',
  tz: 'UTC',
  prefs: {
    nudge: true,
    weekly: true,
    deadline: true,
    behind: true,
    quietStart: '22:30',
    quietEnd: '07:30',
  },
  today: { minutes: 20, thresholdMinutes: 60, streakCurrent: 12, qualifiesToday: false },
  week: {
    thisScore: 87,
    lastScore: 79,
    verdict: 'Ahead',
    diff: 8,
    topicsThisWeek: 8,
    topicsLastWeek: 5,
    weekNumber: 6,
  },
  deadlines: [],
  sentToday: [],
  pushesSentToday: 0,
}
const run = (over: Partial<NotificationInput>) => decideNotifications({ ...base, ...over })
const at = (nowIso: string, over: Partial<NotificationInput> = {}) => run({ nowIso, ...over })
const types = (d: { type: NotificationType }[]) => d.map((x) => x.type)

const dl = (
  id: string,
  daysLeft: number,
  status: NotificationInput['deadlines'][number]['status'],
) => ({
  id,
  title: `Deadline ${id}`,
  daysLeft,
  status,
  detail: '4 topics left.',
})
const behindWeek = { ...base.week, verdict: 'Behind' as const, diff: -6, lastScore: 93 }

describe('localParts', () => {
  it('computes local date, time and weekday from a UTC instant', () => {
    expect(localParts('2026-12-14T20:00:00Z', 'UTC')).toEqual({
      date: '2026-12-14',
      hour: 20,
      minute: 0,
      weekday: 1,
    })
    // Crosses the date line: 20:00Z Monday is 01:30 Tuesday in Kolkata.
    expect(localParts('2026-12-14T20:00:00Z', 'Asia/Kolkata')).toEqual({
      date: '2026-12-15',
      hour: 1,
      minute: 30,
      weekday: 2,
    })
  })
  it('reports midnight as hour 0, Sunday as 7', () => {
    expect(localParts('2026-12-20T00:05:00Z', 'UTC')).toMatchObject({
      hour: 0,
      minute: 5,
      weekday: 7,
    })
  })
})

describe('isQuiet', () => {
  it('handles a window crossing midnight, [start, end)', () => {
    expect(isQuiet('23:00', '22:30', '07:30')).toBe(true)
    expect(isQuiet('06:00', '22:30', '07:30')).toBe(true)
    expect(isQuiet('22:30', '22:30', '07:30')).toBe(true)
    expect(isQuiet('22:29', '22:30', '07:30')).toBe(false)
    expect(isQuiet('07:29', '22:30', '07:30')).toBe(true)
    expect(isQuiet('07:30', '22:30', '07:30')).toBe(false)
    expect(isQuiet('12:00', '22:30', '07:30')).toBe(false)
  })
  it('handles a same-day window and an empty window', () => {
    expect(isQuiet('13:00', '12:00', '14:00')).toBe(true)
    expect(isQuiet('14:00', '12:00', '14:00')).toBe(false)
    expect(isQuiet('03:00', '00:00', '00:00')).toBe(false)
  })
})

describe('daily nudge (A44)', () => {
  it('fires at 20:00 with the exact minutes needed', () => {
    const out = at('2026-12-14T20:00:00Z')
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      type: 'nudge',
      key: '2026-12-14',
      body: '40 min more keeps your 12-day streak.',
    })
  })
  it('stays within its 15-minute window', () => {
    expect(at('2026-12-14T19:59:00Z')).toEqual([])
    expect(types(at('2026-12-14T20:14:00Z'))).toEqual(['nudge'])
    expect(at('2026-12-14T20:15:00Z')).toEqual([])
  })
  it('is skipped when today already qualifies or minutes meet the threshold', () => {
    expect(at('2026-12-14T20:00:00Z', { today: { ...base.today, qualifiesToday: true } })).toEqual(
      [],
    )
    expect(at('2026-12-14T20:00:00Z', { today: { ...base.today, minutes: 60 } })).toEqual([])
  })
  it('words a zero streak as starting a new one', () => {
    const out = at('2026-12-14T20:00:00Z', { today: { ...base.today, streakCurrent: 0 } })
    expect(out[0]?.body).toBe('40 min today starts a new streak.')
  })
})

describe('time zones', () => {
  it('is 20:00 in Asia/Kolkata at 14:30Z but not in UTC', () => {
    expect(types(at('2026-12-14T14:30:00Z', { tz: 'Asia/Kolkata' }))).toEqual(['nudge'])
    expect(at('2026-12-14T14:30:00Z', { tz: 'UTC' })).toEqual([])
  })
  it('uses the local date for the key', () => {
    const out = at('2026-12-14T14:30:00Z', { tz: 'Asia/Kolkata' })
    expect(out[0]?.key).toBe('2026-12-14')
  })
})

describe('daily cap (A45)', () => {
  it('sends nothing when two pushes were already sent', () => {
    expect(at('2026-12-14T20:00:00Z', { pushesSentToday: 2 })).toEqual([])
    expect(at('2026-12-14T20:00:00Z', { pushesSentToday: 5 })).toEqual([])
  })
  it('sends only what capacity remains, by priority (nudge before behind)', () => {
    const wed = '2026-12-16T20:00:00Z'
    expect(types(at(wed, { week: behindWeek }))).toEqual(['nudge', 'behind'])
    expect(types(at(wed, { week: behindWeek, pushesSentToday: 1 }))).toEqual(['nudge'])
  })
  it('drops the lowest-priority deadlines when three are due and the cap is 2', () => {
    const out = at('2026-12-14T09:00:00Z', {
      deadlines: [dl('c', 3, 'On track'), dl('a', 0, 'At risk'), dl('b', 3, 'At risk')],
    })
    expect(out.map((o) => o.key)).toEqual(['a:0', 'b:3'])
  })
})

describe('quiet hours (A46)', () => {
  it('sends nothing at 23:00 or 06:00 even when a type is due', () => {
    // Make a slot land in quiet hours via a custom window.
    const prefs = { ...base.prefs, quietStart: '19:00', quietEnd: '21:00' }
    expect(at('2026-12-14T20:00:00Z', { prefs })).toEqual([])
    expect(at('2026-12-14T23:00:00Z')).toEqual([])
    expect(at('2026-12-14T06:00:00Z')).toEqual([])
  })
  it('treats the end as allowed: 07:30 is not quiet, 07:29 is', () => {
    const d = [dl('x', 0, 'At risk')]
    const prefs = { ...base.prefs, quietStart: '22:30', quietEnd: '09:00' }
    expect(at('2026-12-14T09:00:00Z', { deadlines: d, prefs })).toHaveLength(1)
    expect(at('2026-12-14T08:59:00Z', { deadlines: d, prefs })).toEqual([])
    expect(isQuiet('07:30', '22:30', '07:30')).toBe(false)
  })
  it('applies quiet hours in the user time zone', () => {
    // 17:30Z is 23:00 in Kolkata: quiet, although it is mid-evening in UTC.
    expect(
      at('2026-12-14T17:30:00Z', { tz: 'Asia/Kolkata', deadlines: [dl('x', 0, 'At risk')] }),
    ).toEqual([])
  })
})

describe('weekly report (A48)', () => {
  const sunday = '2026-12-20T21:00:00Z'
  it('fires Sunday 21:00 with both scores', () => {
    const out = at(sunday)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      type: 'weekly',
      title: 'Week 6 report',
      body: 'Score 87.0 vs 79.0. 3 more topics than last week.',
    })
  })
  it('uses the baseline wording when there is no last week', () => {
    const out = at(sunday, {
      week: {
        ...base.week,
        thisScore: 21.4,
        lastScore: null,
        verdict: 'Baseline',
        diff: null,
        topicsLastWeek: null,
      },
    })
    expect(out[0]?.body).toBe('Score 21.4. Baseline week, next week you compete with this.')
  })
  it('words fewer and equal topic counts', () => {
    const fewer = at(sunday, { week: { ...base.week, topicsThisWeek: 4, topicsLastWeek: 5 } })
    expect(fewer[0]?.body).toBe('Score 87.0 vs 79.0. 1 fewer topic than last week.')
    const same = at(sunday, { week: { ...base.week, topicsThisWeek: 5, topicsLastWeek: 5 } })
    expect(same[0]?.body).toBe('Score 87.0 vs 79.0. Same 5 topics as last week.')
  })
  it('does not fire on other days or other times', () => {
    expect(at('2026-12-19T21:00:00Z')).toEqual([])
    expect(at('2026-12-20T20:45:00Z')).toEqual([])
  })
})

describe('deadline alerts', () => {
  const nine = '2026-12-14T09:00:00Z'
  it('fires at 09:00 for 3 days and 0 days left', () => {
    const out = at(nine, { deadlines: [dl('p1', 3, 'On track'), dl('p2', 0, 'At risk')] })
    expect(out.map((o) => o.key)).toEqual(['p2:0', 'p1:3'])
    expect(out[0]?.body).toContain('due today')
  })
  it('ignores other day counts, Done deadlines and other times', () => {
    expect(at(nine, { deadlines: [dl('a', 2, 'At risk'), dl('b', 4, 'At risk')] })).toEqual([])
    expect(at(nine, { deadlines: [dl('a', 3, 'Done'), dl('b', 0, 'Done')] })).toEqual([])
    expect(at('2026-12-14T10:00:00Z', { deadlines: [dl('a', 3, 'At risk')] })).toEqual([])
  })
})

describe('behind pace', () => {
  const wed = '2026-12-16T20:00:00Z'
  const noNudge = { today: { ...base.today, qualifiesToday: true } }
  it('fires Wednesday 20:00 when Behind', () => {
    const out = at(wed, { week: behindWeek, ...noNudge })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      type: 'behind',
      body: "You're 6.0 points behind last Wednesday. One more session closes the gap.",
    })
  })
  it('does not fire on other days or when not Behind', () => {
    expect(at('2026-12-15T20:00:00Z', { week: behindWeek, ...noNudge })).toEqual([])
    expect(at(wed, { week: { ...behindWeek, verdict: 'Level' }, ...noNudge })).toEqual([])
  })
})

describe('preferences and idempotency', () => {
  it('skips types whose pref is off', () => {
    const off = { ...base.prefs, nudge: false, weekly: false, deadline: false, behind: false }
    expect(at('2026-12-14T20:00:00Z', { prefs: off })).toEqual([])
    expect(at('2026-12-20T21:00:00Z', { prefs: off })).toEqual([])
    expect(at('2026-12-14T09:00:00Z', { prefs: off, deadlines: [dl('a', 0, 'At risk')] })).toEqual(
      [],
    )
    expect(at('2026-12-16T20:00:00Z', { prefs: off, week: behindWeek })).toEqual([])
    const noNudge = { ...base.prefs, nudge: false }
    expect(types(at('2026-12-16T20:00:00Z', { prefs: noNudge, week: behindWeek }))).toEqual([
      'behind',
    ])
  })
  it('skips an item already sent today (overlapping runs)', () => {
    const now = '2026-12-14T20:00:00Z'
    expect(at(now, { sentToday: [{ type: 'nudge', key: '2026-12-14' }] })).toEqual([])
    expect(types(at(now, { sentToday: [{ type: 'nudge', key: 'other' }] }))).toEqual(['nudge'])
    const d = [dl('a', 3, 'At risk'), dl('b', 0, 'At risk')]
    const out = at('2026-12-14T09:00:00Z', {
      deadlines: d,
      sentToday: [{ type: 'deadline', key: 'a:3' }],
    })
    expect(out.map((o) => o.key)).toEqual(['b:0'])
  })
})

describe('C10: every title and body states a number', () => {
  it('holds for each type, including edge wordings', () => {
    const outs = [
      at('2026-12-14T20:00:00Z'),
      at('2026-12-14T20:00:00Z', { today: { ...base.today, streakCurrent: 0 } }),
      at('2026-12-20T21:00:00Z'),
      at('2026-12-20T21:00:00Z', {
        week: {
          ...base.week,
          lastScore: null,
          verdict: 'Baseline',
          diff: null,
          topicsLastWeek: null,
        },
      }),
      at('2026-12-20T21:00:00Z', { week: { ...base.week, topicsThisWeek: 5, topicsLastWeek: 5 } }),
      at('2026-12-16T20:00:00Z', { week: behindWeek }),
      at('2026-12-14T09:00:00Z', {
        deadlines: [
          { ...dl('z', 0, 'At risk'), title: 'Algebra', detail: '' },
          { ...dl('y', 3, 'At risk'), title: 'Geometry', detail: '' },
        ],
      }),
    ].flat()
    expect(outs.length).toBeGreaterThanOrEqual(7)
    for (const o of outs) {
      expect(o.title).toMatch(/\d/)
      expect(o.body).toMatch(/\d/)
    }
  })
})
