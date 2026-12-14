import { buildIcs, escapeIcsText, foldLine, icsFingerprint } from './ics'
import type { Deadline, PlanWeek } from './types'

const settings = {
  weekdayMinutes: 120,
  saturdayMinutes: 240,
  sundayMinutes: 180,
  weekdaySlot: '19:00',
  weekendSlot: '09:00',
  planStart: '2026-12-14', // Monday
  examDate: '2027-11-21',
}

const bucket = (n: number) => ({ QA: n, DILR: 0, VARC: 0, Revision: 0 })

const plan: PlanWeek[] = [
  {
    weekStart: '2026-12-14',
    phaseId: 1,
    days: [{ date: '2026-12-20', minutes: bucket(210), label: 'Full mock + analysis' }],
    assignments: [],
    dueTopicIds: [],
    mockDays: ['2026-12-20'],
    updatedAt: '2026-12-14T00:00:00.000Z',
  },
]

const longTitle = 'Café ✓ — ' + 'é,日本語;'.repeat(40) + 'x'.repeat(200)

function dl(id: string, title: string, deleted = false): Deadline {
  return {
    id,
    createdAt: '',
    updatedAt: '',
    deleted,
    title,
    date: '2027-01-10',
    kind: 'custom',
    phaseId: null,
    linkedTopicIds: [],
    targetStage: null,
  }
}

const deadlines = [dl('d1', longTitle), dl('d2', 'Gone', true)]
const base = { plan, deadlines, settings }

const unfold = (ics: string) => ics.replace(/\r\n /g, '')
const events = (ics: string) =>
  unfold(ics)
    .split('BEGIN:VEVENT\r\n')
    .slice(1)
    .map((e) => e.split('END:VEVENT')[0]!)
const uidOf = (e: string) => /UID:(.*)\r\n/.exec(e)![1]!
const find = (ics: string, uid: string) => events(ics).find((e) => uidOf(e) === uid)

describe('ics', () => {
  it('has header, CRLF only, balanced blocks', () => {
    const ics = buildIcs({ ...base, now: '2026-12-14T10:00:00.000Z' })
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//CAT Tracker//EN\r\n')).toBe(
      true,
    )
    expect(ics).toContain(
      'CALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nX-WR-CALNAME:CAT Prep Tracker\r\n',
    )
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    const count = (s: string) => ics.split(s).length - 1
    expect(count('BEGIN:VEVENT')).toBe(count('END:VEVENT'))
    expect(count('BEGIN:VALARM')).toBe(count('END:VALARM'))
    expect(count('BEGIN:VEVENT')).toBe(5) // weekday, sat, sun, mock, 1 deadline
  })

  it('A33: UIDs stable across now; DTEND changes with minutes, UID does not; fingerprint', () => {
    const a = buildIcs({ ...base, now: '2026-12-14T10:00:00.000Z' })
    const b = buildIcs({ ...base, now: '2027-03-01T08:30:00.000Z' })
    const uids = (s: string) => events(s).map(uidOf)
    expect(uids(a)).toEqual(uids(b))
    expect(a).toContain('DTSTAMP:20261214T100000Z')
    expect(a).not.toBe(b)

    const changed = { ...base, settings: { ...settings, weekdayMinutes: 90 } }
    const c = buildIcs(changed)
    expect(uids(c)).toEqual(uids(a))
    expect(find(a, 'slot-weekday@cat-tracker')).toContain('DTEND:20261214T210000')
    expect(find(c, 'slot-weekday@cat-tracker')).toContain('DTEND:20261214T203000')
    expect(icsFingerprint(changed)).not.toBe(icsFingerprint(base))
    expect(icsFingerprint({ ...base })).toBe(icsFingerprint(base))
    expect(icsFingerprint(base)).toMatch(/^[0-9a-f]{8}$/)
  })

  it('weekday slot is Monday 19:00 floating with RRULE', () => {
    const e = find(buildIcs(base), 'slot-weekday@cat-tracker')!
    expect(e).toContain('DTSTART:20261214T190000\r\n')
    expect(e).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20271121T235959\r\n')
    expect(e).toContain('SUMMARY:CAT study session')
    expect(e).toContain('TRIGGER:PT0M')
    expect(find(buildIcs(base), 'slot-sat@cat-tracker')).toContain('DTSTART:20261219T090000')
    expect(find(buildIcs(base), 'slot-sun@cat-tracker')).toContain('DTEND:20261220T120000')
  })

  it('omits events with 0 minutes', () => {
    const ics = buildIcs({ ...base, settings: { ...settings, saturdayMinutes: 0 } })
    expect(find(ics, 'slot-sat@cat-tracker')).toBeUndefined()
    expect(find(ics, 'slot-sun@cat-tracker')).toBeDefined()
  })

  it('every physical line <= 75 octets, folding round-trips', () => {
    const ics = buildIcs(base)
    const enc = new TextEncoder()
    for (const l of ics.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75)
    expect(ics).toMatch(/\r\n [^\r\n]/)
    const e = find(ics, 'deadline-d1@cat-tracker')!
    expect(e).toContain(`SUMMARY:${escapeIcsText(longTitle)}\r\n`)
    expect(
      foldLine('A'.repeat(200))
        .split('\r\n')
        .every((l, i) => (i === 0 ? true : l.startsWith(' '))),
    ).toBe(true)
    expect(unfold(foldLine('SUMMARY:' + 'é'.repeat(100)))).toBe('SUMMARY:' + 'é'.repeat(100))
  })

  it('escapes text', () => {
    const BS = String.fromCharCode(92)
    expect(escapeIcsText('a,b;c' + BS + 'd\ne')).toBe(
      'a' + BS + ',b' + BS + ';c' + BS + BS + 'd' + BS + 'ne',
    )
  })

  it('deadlines: all-day, two alarms, deleted omitted', () => {
    const ics = buildIcs(base)
    const e = find(ics, 'deadline-d1@cat-tracker')!
    expect(e).toContain('DTSTART;VALUE=DATE:20270110')
    expect(e).toContain('DTEND;VALUE=DATE:20270111')
    expect(e.split('BEGIN:VALARM').length - 1).toBe(2)
    expect(e).toContain('TRIGGER:-P3D')
    expect(e).toContain('TRIGGER:PT9H')
    expect(find(ics, 'deadline-d2@cat-tracker')).toBeUndefined()
    expect(icsFingerprint({ ...base, deadlines: [dl('d1', longTitle)] })).toBe(icsFingerprint(base))
  })

  it('mock day event uses weekend slot and planned minutes', () => {
    const e = find(buildIcs(base), 'mock-2026-12-20@cat-tracker')!
    expect(e).toContain('DTSTART:20261220T090000')
    expect(e).toContain('DTEND:20261220T123000')
    expect(e).toContain('SUMMARY:CAT mock + analysis')
  })
})
