import { useState } from 'react'
import type { ScoreBreakdown, Verdict } from '../../domain/types'
import { Card } from './ui'

export interface ScoreCompareProps {
  current: ScoreBreakdown
  previous: ScoreBreakdown | null
  verdict: Verdict
  diff: number | null
  /** e.g. 'Wednesday' */
  throughDayLabel: string
}

export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const VERDICT_TONE: Record<Verdict, string> = {
  Ahead: 'text-emerald-700',
  Behind: 'text-indigo-700',
  Level: 'text-slate-700',
  Baseline: 'text-slate-700',
}

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`
const fmt = (n: number | null, suffix = '') =>
  n === null ? '–' : `${Math.round(n * 10) / 10}${suffix}`

function componentRows(b: ScoreBreakdown) {
  const r = b.raw
  return [
    {
      name: 'Effort',
      value: b.effort,
      weight: b.weights.effort,
      raw: `${r.minutesLogged} of ${r.minutesPlanned} min`,
    },
    {
      name: 'Coverage',
      value: b.coverage,
      weight: b.weights.coverage,
      raw: `${r.netStageMoves} of ${Math.round(r.plannedStageMoves * 10) / 10} stage moves`,
    },
    {
      name: 'Results',
      value: b.results,
      weight: b.weights.results,
      raw:
        r.accuracy === null && r.mocks === 0
          ? 'no attempts yet'
          : `accuracy ${fmt(r.accuracy, '%')}, ${r.mocks} mock${r.mocks === 1 ? '' : 's'}${
              r.avgPercentile !== null ? ` (avg ${fmt(r.avgPercentile, '%ile')})` : ''
            }`,
    },
  ]
}

function Breakdown({ title, b }: { title: string; b: ScoreBreakdown }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">
        {title}: {b.score.toFixed(1)}
      </h3>
      <ul className="mt-1 space-y-1 text-sm text-slate-700">
        {componentRows(b).map((c) => (
          <li key={c.name}>
            <span className="font-medium">{c.name}</span>{' '}
            {c.value === null
              ? 'excluded'
              : `${c.value.toFixed(1)} × ${Math.round(c.weight * 100)}%`}
            <span className="block text-xs text-slate-500">{c.raw}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ScoreCompare({
  current,
  previous,
  verdict,
  diff,
  throughDayLabel,
}: ScoreCompareProps) {
  const [open, setOpen] = useState(false)
  return (
    <Card title={`Vs last week, through ${throughDayLabel}`}>
      {verdict === 'Baseline' ? (
        <p className="font-[family-name:var(--font-display)] text-3xl font-semibold text-slate-700">
          Baseline week
        </p>
      ) : (
        <p className="flex items-baseline gap-3">
          <span
            className={`font-[family-name:var(--font-display)] text-4xl font-semibold ${VERDICT_TONE[verdict]}`}
          >
            {verdict}
          </span>
          {diff !== null && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-base font-semibold">
              {signed(diff)}
            </span>
          )}
        </p>
      )}
      <p className="mt-1 text-sm text-slate-600">
        This week {current.score.toFixed(1)}
        {previous ? ` · last week ${previous.score.toFixed(1)}` : ' · no earlier week to compare'}
      </p>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="mt-2 min-h-11 text-sm font-medium text-indigo-700 underline"
      >
        How is this calculated?
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <p className="text-xs text-slate-500">
            Score = Effort, Coverage and Results, weighted. A component with no data is excluded and
            the rest scale up.
          </p>
          <Breakdown title="This week" b={current} />
          {previous && <Breakdown title="Last week" b={previous} />}
        </div>
      )}
    </Card>
  )
}
