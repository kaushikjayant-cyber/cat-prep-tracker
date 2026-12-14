import { addDays } from '../../domain/dates'
import { PLAN_BUCKETS, STAGES, type LocalDate, type MinutesByBucket } from '../../domain/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** `14 Dec` */
export function shortDate(d: LocalDate): string {
  return `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
}

export function weekRangeText(monday: LocalDate): string {
  const sunday = addDays(monday, 6)
  return `${shortDate(monday)} – ${shortDate(sunday)} ${sunday.slice(0, 4)}`
}

export function dowLabel(index: number): string {
  return DOW[index] ?? ''
}

export function sumBuckets(list: MinutesByBucket[]): MinutesByBucket {
  const total: MinutesByBucket = { QA: 0, DILR: 0, VARC: 0, Revision: 0 }
  for (const m of list) for (const b of PLAN_BUCKETS) total[b] += m[b]
  return total
}

export function totalMinutes(m: MinutesByBucket): number {
  return PLAN_BUCKETS.reduce((n, b) => n + m[b], 0)
}

export function StageChip({ stage }: { stage: number }) {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {STAGES[stage] ?? 'Not started'}
    </span>
  )
}
