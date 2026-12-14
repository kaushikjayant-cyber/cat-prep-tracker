/**
 * ICS calendar export (spec B12, plan T12). RFC 5545, floating local times,
 * stable UIDs so re-imports update events instead of duplicating them.
 * Imports only other src/domain files.
 */
import { addDays, dayOfWeek } from './dates'
import type { Deadline, IsoTime, LocalDate, PlanWeek, Settings } from './types'

export type IcsSettings = Pick<
  Settings,
  | 'weekdayMinutes'
  | 'saturdayMinutes'
  | 'sundayMinutes'
  | 'weekdaySlot'
  | 'weekendSlot'
  | 'planStart'
  | 'examDate'
>

export interface IcsInput {
  plan: PlanWeek[]
  deadlines: Deadline[]
  settings: IcsSettings
  now?: IsoTime
}

const CRLF = '\r\n'
const encoder = new TextEncoder()
const BS = String.fromCharCode(92)

/** Escape a TEXT value: backslash, semicolon, comma, newline. */
export function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, (m) => BS + m)
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

/**
 * Fold a logical line so every physical line is at most 75 octets (UTF-8).
 * Continuation lines start with one space (counted in the 75). Never splits a
 * multi-byte character. Returns the physical lines joined with CRLF.
 */
export function foldLine(line: string): string {
  const out: string[] = []
  let cur = ''
  let curBytes = 0
  let limit = 75
  for (const ch of line) {
    const n = encoder.encode(ch).length
    if (curBytes + n > limit) {
      out.push(cur)
      cur = ' '
      curBytes = 1
      limit = 75
    }
    cur += ch
    curBytes += n
  }
  out.push(cur)
  return out.join(CRLF)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function compactDate(d: LocalDate): string {
  return d.replace(/-/g, '')
}

function parseSlot(slot: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(slot)
  if (!m) throw new Error(`Invalid slot time: ${slot}`)
  return Number(m[1]) * 60 + Number(m[2])
}

/** Floating local date-time for `date` + `minuteOfDay` (may roll past midnight). */
function floating(date: LocalDate, minuteOfDay: number): string {
  const dayOffset = Math.floor(minuteOfDay / 1440)
  const rem = minuteOfDay - dayOffset * 1440
  return `${compactDate(addDays(date, dayOffset))}T${pad(Math.floor(rem / 60))}${pad(rem % 60)}00`
}

function stamp(now: IsoTime | undefined): string {
  const d = now ? new Date(now) : new Date()
  const t = Number.isNaN(d.getTime()) ? new Date() : d
  return (
    `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}` +
    `T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}Z`
  )
}

function firstOnOrAfter(from: LocalDate, weekdays: number[]): LocalDate {
  let d = from
  for (let i = 0; i < 7; i++) {
    if (weekdays.includes(dayOfWeek(d))) return d
    d = addDays(d, 1)
  }
  return from
}

function alarm(trigger: string, description: string): string[] {
  return [
    'BEGIN:VALARM',
    `TRIGGER:${trigger}`,
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(description)}`,
    'END:VALARM',
  ]
}

export function buildIcs(input: IcsInput): string {
  const { plan, deadlines, settings } = input
  const dtstamp = stamp(input.now)
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CAT Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:CAT Prep Tracker',
  ]
  const until = `${compactDate(settings.examDate)}T235959`

  const recurring = (uid: string, byday: string, days: number[], slot: string, minutes: number) => {
    if (minutes <= 0) return
    const start = parseSlot(slot)
    const first = firstOnOrAfter(settings.planStart, days)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@cat-tracker`,
      `DTSTAMP:${dtstamp}`,
      'SEQUENCE:0',
      `DTSTART:${floating(first, start)}`,
      `DTEND:${floating(first, start + minutes)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byday};UNTIL=${until}`,
      'SUMMARY:CAT study session',
      ...alarm('PT0M', 'Study time'),
      'END:VEVENT',
    )
  }
  recurring(
    'slot-weekday',
    'MO,TU,WE,TH,FR',
    [1, 2, 3, 4, 5],
    settings.weekdaySlot,
    settings.weekdayMinutes,
  )
  recurring('slot-sat', 'SA', [6], settings.weekendSlot, settings.saturdayMinutes)
  recurring('slot-sun', 'SU', [7], settings.weekendSlot, settings.sundayMinutes)

  // Mock days: unique, sorted.
  const planDays = new Map<LocalDate, number>()
  for (const w of plan) {
    for (const d of w.days) {
      planDays.set(
        d.date,
        Object.values(d.minutes).reduce((a, b) => a + b, 0),
      )
    }
  }
  const mockDays = [...new Set(plan.flatMap((w) => w.mockDays))].sort()
  for (const date of mockDays) {
    const slot = dayOfWeek(date) >= 6 ? settings.weekendSlot : settings.weekdaySlot
    const start = parseSlot(slot)
    const minutes = planDays.get(date) ?? 0
    lines.push(
      'BEGIN:VEVENT',
      `UID:mock-${date}@cat-tracker`,
      `DTSTAMP:${dtstamp}`,
      'SEQUENCE:0',
      `DTSTART:${floating(date, start)}`,
      `DTEND:${floating(date, start + minutes)}`,
      'SUMMARY:CAT mock + analysis',
      ...alarm('PT0M', 'Mock test'),
      'END:VEVENT',
    )
  }

  const live = deadlines.filter((d) => !d.deleted).sort((a, b) => a.id.localeCompare(b.id))
  for (const dl of live) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:deadline-${dl.id}@cat-tracker`,
      `DTSTAMP:${dtstamp}`,
      'SEQUENCE:0',
      `DTSTART;VALUE=DATE:${compactDate(dl.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(dl.date, 1))}`,
      `SUMMARY:${escapeIcsText(dl.title)}`,
      ...alarm('-P3D', `Due in 3 days: ${dl.title}`),
      ...alarm('PT9H', `Due today: ${dl.title}`),
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join(CRLF) + CRLF
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (const b of encoder.encode(s)) {
    h ^= b
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** Deterministic hash of everything that affects the export; ignores `now`. */
export function icsFingerprint(input: Omit<IcsInput, 'now'>): string {
  const s = input.settings
  const canonical = {
    m: [s.weekdayMinutes, s.saturdayMinutes, s.sundayMinutes],
    slots: [s.weekdaySlot, s.weekendSlot],
    planStart: s.planStart,
    examDate: s.examDate,
    mocks: [...new Set(input.plan.flatMap((w) => w.mockDays))].sort(),
    deadlines: input.deadlines
      .filter((d) => !d.deleted)
      .map((d) => [d.id, d.date, d.title])
      .sort((a, b) => (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0)),
  }
  return fnv1a(JSON.stringify(canonical))
}
