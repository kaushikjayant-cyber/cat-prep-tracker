/**
 * Notification decision logic (spec B15, C10, C11; plan T32). Pure: takes already-computed
 * numbers and a clock instant, returns which pushes to send now. No third-party imports and
 * no imports from outside src/domain, because the Deno edge function bundles this file.
 *
 * The edge function runs every 15 minutes, so a type is due in the 15-minute window that
 * starts at its slot (20:00 means 20:00 to 20:14 local time).
 */

export type NotificationType = 'nudge' | 'weekly' | 'deadline' | 'behind'

export interface NotificationPrefs {
  nudge: boolean
  weekly: boolean
  deadline: boolean
  behind: boolean
  /** `HH:MM`, 24 h. Quiet window is [quietStart, quietEnd) and may cross midnight. */
  quietStart: string
  quietEnd: string
}

export interface NotificationInput {
  /** A UTC instant, ISO-8601. */
  nowIso: string
  /** IANA zone, e.g. 'Asia/Kolkata'. */
  tz: string
  prefs: NotificationPrefs
  today: {
    minutes: number
    thresholdMinutes: number
    streakCurrent: number
    qualifiesToday: boolean
  }
  week: {
    thisScore: number
    lastScore: number | null
    verdict: 'Ahead' | 'Behind' | 'Level' | 'Baseline'
    diff: number | null
    topicsThisWeek: number
    topicsLastWeek: number | null
    weekNumber: number
  }
  deadlines: {
    id: string
    title: string
    daysLeft: number
    status: 'Done' | 'On track' | 'At risk' | 'Missed'
    detail: string
  }[]
  sentToday: { type: string; key: string }[]
  pushesSentToday: number
}

export interface NotificationDecision {
  type: NotificationType
  key: string
  title: string
  body: string
}

export interface LocalParts {
  date: string
  hour: number
  minute: number
  /** 1 = Monday … 7 = Sunday. */
  weekday: number
}

export const DAILY_CAP = 2
export const WINDOW_MINUTES = 15

/** Highest priority first (spec B15). */
export const PRIORITY: readonly NotificationType[] = ['deadline', 'nudge', 'weekly', 'behind']

const WEEKDAY_NUMBER: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
}
const WEEKDAY_NAME = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

export function localParts(nowIso: string, tz: string): LocalParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  })
  const get: Record<string, string> = {}
  for (const p of fmt.formatToParts(new Date(nowIso))) get[p.type] = p.value
  return {
    date: `${get.year}-${get.month}-${get.day}`,
    hour: Number(get.hour) % 24,
    minute: Number(get.minute),
    weekday: WEEKDAY_NUMBER[get.weekday ?? ''] ?? 1,
  }
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':')
  return Number(h) * 60 + Number(m)
}

/**
 * True when `localHHMM` falls in the quiet window [start, end). A window with start > end
 * crosses midnight (22:30 to 07:30). start === end means no quiet window. The end instant
 * itself is allowed, so 07:30 is not quiet for 22:30 to 07:30.
 */
export function isQuiet(localHHMM: string, start: string, end: string): boolean {
  const t = toMinutes(localHHMM)
  const s = toMinutes(start)
  const e = toMinutes(end)
  if (s === e) return false
  return s < e ? t >= s && t < e : t >= s || t < e
}

const fmt1 = (n: number): string => n.toFixed(1)
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

function inWindow(p: LocalParts, hour: number, minute: number): boolean {
  const t = p.hour * 60 + p.minute
  const slot = hour * 60 + minute
  return t >= slot && t < slot + WINDOW_MINUTES
}

function topicsLine(thisWeek: number, lastWeek: number | null): string {
  if (lastWeek === null) return ''
  const d = thisWeek - lastWeek
  if (d > 0) return ` ${d} more ${d === 1 ? 'topic' : 'topics'} than last week.`
  if (d < 0) return ` ${-d} fewer ${d === -1 ? 'topic' : 'topics'} than last week.`
  return ` Same ${plural(thisWeek, 'topic')} as last week.`
}

export function decideNotifications(input: NotificationInput): NotificationDecision[] {
  const { prefs, today, week } = input
  const p = localParts(input.nowIso, input.tz)
  const hhmm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
  if (isQuiet(hhmm, prefs.quietStart, prefs.quietEnd)) return []

  const due: NotificationDecision[] = []

  if (prefs.deadline && inWindow(p, 9, 0)) {
    const mine = input.deadlines
      .filter((d) => d.status !== 'Done' && (d.daysLeft === 3 || d.daysLeft === 0))
      .sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id))
    for (const d of mine) {
      const when = d.daysLeft === 0 ? 'today, 0 days left' : `in ${plural(d.daysLeft, 'day')}`
      due.push({
        type: 'deadline',
        key: `${d.id}:${d.daysLeft}`,
        title: d.daysLeft === 0 ? 'Deadline today, 0 days left' : `Deadline in ${d.daysLeft} days`,
        body: `${d.title} is due ${when}. ${d.detail}`.trim(),
      })
    }
  }

  if (
    prefs.nudge &&
    inWindow(p, 20, 0) &&
    !today.qualifiesToday &&
    today.minutes < today.thresholdMinutes
  ) {
    const need = Math.ceil(today.thresholdMinutes - today.minutes)
    due.push({
      type: 'nudge',
      key: p.date,
      title: `${need} min to go today`,
      body:
        today.streakCurrent > 0
          ? `${need} min more keeps your ${today.streakCurrent}-day streak.`
          : `${need} min today starts a new streak.`,
    })
  }

  if (prefs.weekly && p.weekday === 7 && inWindow(p, 21, 0)) {
    const baseline = week.lastScore === null || week.verdict === 'Baseline'
    due.push({
      type: 'weekly',
      key: p.date,
      title: `Week ${week.weekNumber} report`,
      body: baseline
        ? `Score ${fmt1(week.thisScore)}. Baseline week, next week you compete with this.`
        : `Score ${fmt1(week.thisScore)} vs ${fmt1(week.lastScore as number)}.` +
          topicsLine(week.topicsThisWeek, week.topicsLastWeek),
    })
  }

  if (
    prefs.behind &&
    p.weekday === 3 &&
    inWindow(p, 20, 0) &&
    week.verdict === 'Behind' &&
    week.diff !== null
  ) {
    const gap = fmt1(Math.abs(week.diff))
    due.push({
      type: 'behind',
      key: p.date,
      title: `${gap} points behind pace`,
      body: `You're ${gap} points behind last ${WEEKDAY_NAME[p.weekday]}. One more session closes the gap.`,
    })
  }

  const sent = new Set(input.sentToday.map((s) => `${s.type}|${s.key}`))
  const fresh = due.filter((d) => !sent.has(`${d.type}|${d.key}`))
  // Array.prototype.sort is stable, so deadlines keep their closest-first order.
  fresh.sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type))
  return fresh.slice(0, Math.max(0, DAILY_CAP - input.pushesSentToday))
}
