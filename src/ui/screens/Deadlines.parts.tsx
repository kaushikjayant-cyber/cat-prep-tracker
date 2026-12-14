import { useState } from 'react'
import { Button, Field, inputCls } from '../components/ui'
import { deadlineInputSchema, fieldErrors } from '../../domain/validation'
import { SECTIONS, STAGES, type Deadline, type LocalDate, type Topic } from '../../domain/types'

export interface DeadlineValues {
  title: string
  date: string
  linkedTopicIds: string[]
  targetStage: 0 | 1 | 2 | 3 | 4 | 5 | null
}

export function DeadlineForm({
  deadline,
  topics,
  today,
  onSave,
  onCancel,
}: {
  deadline: Deadline | null
  topics: Topic[]
  today: LocalDate
  onSave: (v: DeadlineValues) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(deadline?.title ?? '')
  const [date, setDate] = useState(deadline?.date ?? today)
  const [linked, setLinked] = useState<string[]>(deadline?.linkedTopicIds ?? [])
  const [stage, setStage] = useState<string>(String(deadline?.targetStage ?? 2))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const toggle = (id: string) =>
    setLinked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = deadlineInputSchema(today).safeParse({
      title,
      date,
      linkedTopicIds: linked,
      targetStage: Number(stage),
    })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setSaving(true)
    try {
      await onSave(parsed.data)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <Field label="Title" error={errors.title}>
        <input
          className={inputCls}
          value={title}
          aria-invalid={!!errors.title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <Field label="Date" error={errors.date}>
        <input
          type="date"
          className={inputCls}
          value={date}
          min={today}
          aria-invalid={!!errors.date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>
      <Field label="Target stage" error={errors.targetStage}>
        <select className={inputCls} value={stage} onChange={(e) => setStage(e.target.value)}>
          {STAGES.map((s, i) => (
            <option key={s} value={i}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">
          Linked topics (optional)
        </legend>
        <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
          {SECTIONS.map((sec) => {
            const list = topics.filter((t) => t.section === sec && !t.deleted && !t.hidden)
            if (!list.length) return null
            return (
              <div key={sec}>
                <p className="text-xs font-semibold text-slate-500">{sec}</p>
                {list.map((t) => (
                  <label key={t.id} className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={linked.includes(t.id)}
                      onChange={() => toggle(t.id)}
                    />
                    {t.name}
                  </label>
                ))}
              </div>
            )
          })}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="flex-1">
          Save deadline
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
