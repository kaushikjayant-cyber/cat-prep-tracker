import { useState } from 'react'
import { useAppState } from '../../data/hooks'
import { dayOfWeek } from '../../domain/dates'
import { BEST_LABELS, type BestKey } from '../../domain/bests'
import { ScoreCompare, WEEKDAY_NAMES } from '../components/ScoreCompare'
import { WeekChart } from '../components/WeekChart'
import { Card, Loading, ScreenTitle } from '../components/ui'

const short = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const r1 = (n: number) => Math.round(n * 10) / 10

export default function Scoreboard() {
  const d = useAppState()
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  if (d === undefined) return <Loading />
  if (d === null) return null

  const hist = d.history
  const wa = hist.find((h) => h.weekStart === (a ?? hist[hist.length - 2]?.weekStart))
  const wb = hist.find((h) => h.weekStart === (b ?? hist[hist.length - 1]?.weekStart))
  const best = hist.reduce((m, h) => Math.max(m, h.score.score), -1)
  const cur = d.thisWeek.raw
  const prev = d.lastWeek?.raw
  const cell = (v: number | null | undefined, suffix = '') =>
    v === null || v === undefined ? '–' : `${r1(v)}${suffix}`
  const metrics: [string, number | null, number | null | undefined, string][] = [
    ['Minutes', cur.minutesLogged, prev?.minutesLogged, ''],
    ['Net stage moves', cur.netStageMoves, prev?.netStageMoves, ''],
    ['Questions attempted', cur.attempted, prev?.attempted, ''],
    ['Accuracy', cur.accuracy, prev?.accuracy, '%'],
    ['Mocks', cur.mocks, prev?.mocks, ''],
  ]

  let covered = ''
  if (wa && wb) {
    const diff = wa.score.raw.netStageMoves - wb.score.raw.netStageMoves
    covered =
      diff === 0
        ? 'Both weeks covered the same number of topics'
        : `Week of ${short(diff > 0 ? wa.weekStart : wb.weekStart)} covered ${Math.abs(diff)} more topic${Math.abs(diff) === 1 ? '' : 's'}`
  }

  return (
    <div className="space-y-4">
      <ScreenTitle>Scoreboard</ScreenTitle>
      <ScoreCompare
        current={d.thisWeek}
        previous={d.lastWeek}
        verdict={d.comparison.verdict}
        diff={d.comparison.diff}
        throughDayLabel={WEEKDAY_NAMES[dayOfWeek(d.today) - 1]!}
      />

      <Card title="This week vs last week">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="font-medium">Metric</th>
              <th className="font-medium">This week</th>
              <th className="font-medium">Last week</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([name, c, p, suf]) => (
              <tr key={name}>
                <th scope="row" className="py-1 text-left font-normal">
                  {name}
                </th>
                <td>{cell(c, suf)}</td>
                <td>{d.lastWeek ? cell(p, suf) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Weekly history">
        {hist.length === 0 ? (
          <p className="text-sm text-slate-600">Your first weekly score appears after Sunday</p>
        ) : (
          <>
            <WeekChart
              data={hist.map((h) => ({
                label: short(h.weekStart),
                score: h.score.score,
                best: h.score.score === best,
              }))}
            />
            <ul aria-label="Completed weeks" className="mt-3 divide-y divide-slate-100 text-sm">
              {[...hist].reverse().map((h) => (
                <li key={h.weekStart} className="flex justify-between py-2">
                  <span>Week of {short(h.weekStart)}</span>
                  <span>
                    {h.score.score.toFixed(1)} · {h.score.raw.minutesLogged} min ·{' '}
                    {h.score.raw.netStageMoves} moves
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {hist.length >= 2 && (
        <Card title="Compare any two weeks">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['Week A', wa, setA],
                ['Week B', wb, setB],
              ] as const
            ).map(([label, sel, set]) => (
              <label key={label} className="block text-sm">
                <span className="mb-1 block font-medium">{label}</span>
                <select
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2"
                  value={sel?.weekStart ?? ''}
                  onChange={(e) => set(e.target.value)}
                >
                  {hist.map((h) => (
                    <option key={h.weekStart} value={h.weekStart}>
                      {short(h.weekStart)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {wa && wb && (
            <div className="mt-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                {[wa, wb].map((w, i) => (
                  <div key={i} data-testid={`compare-${i === 0 ? 'a' : 'b'}`}>
                    <p className="text-lg font-semibold">{w.score.score.toFixed(1)}</p>
                    <p>{w.score.raw.minutesLogged} min</p>
                    <p>{w.score.raw.netStageMoves} stage moves</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 font-medium">{covered}</p>
            </div>
          )}
        </Card>
      )}

      <Card title="Personal bests">
        <ul className="space-y-1 text-sm">
          {(Object.keys(BEST_LABELS) as BestKey[]).map((k) => {
            const v = d.bests[k]
            return (
              <li key={k} className="flex justify-between">
                <span>{BEST_LABELS[k]}</span>
                <span>
                  {v ? `${r1(v.value)}${v.date ? ` · ${short(v.date)}` : ''}` : 'Not set yet'}
                </span>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}
