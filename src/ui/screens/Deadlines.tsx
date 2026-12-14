import { useState } from 'react'
import { Button, Card, Loading, ScreenTitle } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { useAppState, useTopics, useToday } from '../../data/hooks'
import { repo } from '../../data/repo'
import { baseRecord } from '../../domain/ids'
import type { DeadlineStatus } from '../../domain/deadlines'
import type { Deadline } from '../../domain/types'
import { DeadlineForm, type DeadlineValues } from './Deadlines.parts'

const CHIP: Record<DeadlineStatus, string> = {
  Done: 'bg-green-100 text-green-800',
  'On track': 'bg-blue-100 text-blue-800',
  'At risk': 'bg-amber-100 text-amber-800',
  Missed: 'bg-red-100 text-red-800',
}

const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`
const when = (daysLeft: number) =>
  daysLeft >= 0 ? `${plural(daysLeft)} left` : `${plural(-daysLeft)} ago`

export default function Deadlines() {
  const state = useAppState()
  const topics = useTopics()
  const today = useToday()
  const toast = useToast()
  const [editing, setEditing] = useState<Deadline | 'new' | null>(null)

  if (state === undefined || !topics) return <Loading />
  if (state === null) {
    return (
      <div>
        <ScreenTitle>Deadlines</ScreenTitle>
        <p className="text-slate-600">Finish setup to see your deadlines.</p>
      </div>
    )
  }

  const items = [...state.deadlines].sort((a, b) => a.date.localeCompare(b.date))

  async function save(v: DeadlineValues) {
    const prev = editing !== 'new' ? editing : null
    await repo.saveDeadline({
      ...(prev ?? baseRecord()),
      kind: 'custom',
      phaseId: null,
      ...v,
    } as Deadline)
    setEditing(null)
  }

  async function remove(d: Deadline) {
    await repo.softDelete('deadlines', d.id)
    toast.show('Deadline deleted', {
      actionLabel: 'Undo',
      onAction: () => void repo.restore('deadlines', d.id),
    })
  }

  return (
    <div className="space-y-3">
      <ScreenTitle>Deadlines</ScreenTitle>
      <Button onClick={() => setEditing('new')} className="w-full">
        Add deadline
      </Button>
      <ul className="space-y-2">
        {items.map((d) => (
          <li key={d.id}>
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{d.title}</p>
                  <p className="text-sm text-slate-500">
                    {d.date} · {when(d.daysLeft)}
                  </p>
                </div>
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${CHIP[d.status]}`}
                >
                  {d.status}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-700">{d.detail}</p>
              {d.kind === 'phase' && (
                <p className="mt-1 text-xs text-slate-500">Change phase dates in Settings</p>
              )}
              {d.kind === 'custom' && (
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="ghost"
                    aria-label={`Edit ${d.title}`}
                    onClick={() => setEditing(d)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Delete ${d.title}`}
                    onClick={() => void remove(d)}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
      <Sheet
        open={editing !== null}
        title={editing === 'new' || editing === null ? 'Add deadline' : 'Edit deadline'}
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <DeadlineForm
            deadline={editing === 'new' ? null : editing}
            topics={topics}
            today={today}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
