import { useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button, Card, Loading, ScreenTitle } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { useMocks, useToday } from '../../data/hooks'
import { repo } from '../../data/repo'
import { baseRecord } from '../../domain/ids'
import { SECTIONS, type Mock, type MockSection, type Section } from '../../domain/types'
import { MockForm } from './Mocks.parts'

const pct = (s: MockSection): number | null =>
  s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : null

function accuracyTrends(mocksAsc: Mock[]): { section: Section; from: number; to: number }[] {
  const out: { section: Section; from: number; to: number }[] = []
  for (const section of SECTIONS) {
    const vals = mocksAsc
      .map((m) => m.sections.find((s) => s.section === section))
      .map((s) => (s ? pct(s) : null))
      .filter((v): v is number => v !== null)
    if (vals.length >= 2) out.push({ section, from: vals[0]!, to: vals[vals.length - 1]! })
  }
  return out
}

export default function Mocks() {
  const mocks = useMocks()
  const today = useToday()
  const toast = useToast()
  const [editing, setEditing] = useState<Mock | 'new' | null>(null)

  if (!mocks) return <Loading />

  const newestFirst = [...mocks].sort((a, b) => b.date.localeCompare(a.date))
  const percentiles = mocks.map((m) => m.percentile).filter((p): p is number => p !== null)
  const best = percentiles.length ? Math.max(...percentiles) : null
  const chartData = mocks
    .filter((m) => m.kind === 'Full' && m.percentile !== null)
    .map((m) => ({ date: m.date, percentile: m.percentile as number }))
  const trends = accuracyTrends(mocks)

  async function save(input: Omit<Mock, 'id' | 'createdAt' | 'updatedAt' | 'deleted'>) {
    const prev = editing !== 'new' ? editing : null
    await repo.saveMock({ ...(prev ?? baseRecord()), ...input })
    setEditing(null)
  }

  async function remove(m: Mock) {
    await repo.softDelete('mocks', m.id)
    toast.show('Mock deleted', {
      actionLabel: 'Undo',
      onAction: () => void repo.restore('mocks', m.id),
    })
  }

  return (
    <div className="space-y-3">
      <ScreenTitle>Mocks</ScreenTitle>
      <div className="grid grid-cols-2 gap-3">
        <Card title="Mocks taken">
          <p className="text-2xl font-semibold">{mocks.length}</p>
        </Card>
        <Card title="Best percentile">
          <p className="text-2xl font-semibold">{best === null ? '–' : best}</p>
        </Card>
      </div>
      <Button onClick={() => setEditing('new')} className="w-full">
        Add mock
      </Button>

      {chartData.length >= 2 && (
        <Card title="Percentile over time">
          <div style={{ height: 200 }}>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} width={32} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="percentile" stroke="#4f46e5" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      {trends.length > 0 && (
        <Card title="Section accuracy trend">
          <ul className="space-y-1 text-sm">
            {trends.map((t) => (
              <li key={t.section}>
                {t.section} {t.from}% → {t.to}%
              </li>
            ))}
          </ul>
        </Card>
      )}

      {newestFirst.length === 0 ? (
        <p className="py-6 text-center text-slate-500">No mocks yet. Add your first one.</p>
      ) : (
        <ul className="space-y-2">
          {newestFirst.map((m) => (
            <li key={m.id}>
              <Card>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{m.name}</p>
                    <p className="text-sm text-slate-500">
                      {m.date} · {m.kind}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p>Score {m.overallScore}</p>
                    <p>{m.percentile === null ? 'No percentile' : `${m.percentile} percentile`}</p>
                  </div>
                </div>
                <ul className="mt-2 flex flex-wrap gap-3 text-sm text-slate-700">
                  {m.sections.map((s) => {
                    const a = pct(s)
                    return (
                      <li key={s.section}>
                        {s.section} accuracy {a === null ? '–' : `${a}%`}
                      </li>
                    )
                  })}
                </ul>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="ghost"
                    aria-label={`Edit ${m.name}`}
                    onClick={() => setEditing(m)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Delete ${m.name}`}
                    onClick={() => void remove(m)}
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' || editing === null ? 'Add mock' : 'Edit mock'}
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <MockForm
            mock={editing === 'new' ? null : editing}
            today={today}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
