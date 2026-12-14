import { useState, type FormEvent } from 'react'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Button, Field, inputCls, Loading } from '../components/ui'
import { useAppState, useSessions, useSettings, useTopics } from '../../data/hooks'
import type { DerivedState } from '../../data/derive'
import { repo, RepoError } from '../../data/repo'
import { fieldErrors, sessionInputSchema } from '../../domain/validation'
import {
  SESSION_TYPES,
  type Section,
  type Session,
  type SessionType,
  type Topic,
} from '../../domain/types'
import { Segmented, Stepper } from './LogSession.parts'

const QUICK_MINUTES = [15, 30, 45, 60, 90]
const NO_TOPIC = ''

function defaultSection(app: DerivedState): Section {
  let best: Section = 'QA'
  let bestMin = 0
  for (const s of ['QA', 'DILR', 'VARC'] as const) {
    const m = app.todayPlan?.minutes[s] ?? 0
    if (m > bestMin) {
      best = s
      bestMin = m
    }
  }
  return best
}

function plannedTopicId(app: DerivedState, topics: Topic[], section: Section): string {
  const planned = app.todayTopics.find(
    (t) => t.section === section && topics.some((x) => x.id === t.topicId && !x.hidden),
  )
  return planned?.topicId ?? NO_TOPIC
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

function Form({
  app,
  planStart,
  topics,
  editing,
  onClose,
}: {
  app: DerivedState
  planStart: string
  topics: Topic[]
  editing: Session | null
  onClose: () => void
}) {
  const toast = useToast()
  const today = app.today

  const initialSection = editing?.section ?? defaultSection(app)
  const [date, setDate] = useState(editing?.date ?? today)
  const [section, setSection] = useState<Section>(initialSection)
  const [topicId, setTopicId] = useState(
    editing ? (editing.topicId ?? NO_TOPIC) : plannedTopicId(app, topics, initialSection),
  )
  const [type, setType] = useState<SessionType>(editing?.type ?? 'Practice')
  const [minutes, setMinutes] = useState(editing ? String(editing.minutes) : '')
  const [attempted, setAttempted] = useState(String(editing?.attempted ?? 0))
  const [correct, setCorrect] = useState(String(editing?.correct ?? 0))
  const [note, setNote] = useState(editing?.note ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const sectionTopics = topics.filter(
    (t) => t.section === section && (!t.hidden || t.id === editing?.topicId),
  )

  function pickSection(s: Section) {
    setSection(s)
    setTopicId(plannedTopicId(app, topics, s))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setFormError(null)
    const parsed = sessionInputSchema({ today, planStart }).safeParse({
      date,
      section,
      topicId: topicId === NO_TOPIC ? null : topicId,
      type,
      minutes: num(minutes),
      attempted: num(attempted),
      correct: num(correct),
      note,
    })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    const input = parsed.data
    setBusy(true)
    try {
      if (editing) {
        await repo.updateSession(editing.id, input)
        onClose()
        toast.show('Session updated')
        return
      }
      await repo.logSession(input)
      const topic = input.topicId ? topics.find((t) => t.id === input.topicId) : undefined
      onClose()
      const message = `Logged ${input.minutes} min of ${input.section}`
      if (topic && topic.stage === 0) {
        toast.show(message, {
          actionLabel: 'Mark Learned',
          onAction: () => void repo.setStage(topic.id, 1, today),
        })
      } else {
        toast.show(message)
      }
    } catch (err) {
      setBusy(false)
      if (err instanceof RepoError) setFormError(err.message)
      else throw err
    }
  }

  async function remove() {
    if (!editing) return
    const id = editing.id
    try {
      await repo.softDelete('sessions', id)
    } catch (err) {
      if (err instanceof RepoError) return setFormError(err.message)
      throw err
    }
    onClose()
    toast.show('Session deleted', {
      actionLabel: 'Undo',
      onAction: () => void repo.restore('sessions', id),
    })
  }

  const minutesSet = minutes.trim() !== ''

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {formError}
        </p>
      )}

      <Segmented legend="Section" options={SECTIONS_ORDER} value={section} onChange={pickSection} />

      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">Minutes</span>
        <div className="flex flex-wrap gap-2">
          {QUICK_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutes === String(m)}
              aria-label={`${m} minutes`}
              onClick={() => setMinutes(String(m))}
              className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-medium ${
                minutes === String(m)
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-800'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <label htmlFor="log-minutes" className="sr-only">
          Minutes (5 to 600)
        </label>
        <input
          id="log-minutes"
          type="number"
          inputMode="numeric"
          min={5}
          max={600}
          placeholder="Or type minutes"
          value={minutes}
          aria-invalid={errors.minutes ? true : undefined}
          onChange={(e) => setMinutes(e.target.value)}
          className={`${inputCls} mt-2`}
        />
        {errors.minutes && (
          <span role="alert" className="mt-1 block text-sm text-red-600">
            {errors.minutes}
          </span>
        )}
      </div>

      <Field label="Topic" error={errors.topicId}>
        <select className={inputCls} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
          <option value={NO_TOPIC}>No specific topic</option>
          {sectionTopics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>

      <Segmented legend="Type" options={SESSION_TYPES} value={type} onChange={setType} />

      <div className="grid grid-cols-2 gap-3">
        <Stepper
          id="log-attempted"
          label="Attempted"
          value={attempted}
          onChange={setAttempted}
          error={errors.attempted}
        />
        <Stepper
          id="log-correct"
          label="Correct"
          value={correct}
          onChange={setCorrect}
          error={errors.correct}
        />
      </div>

      <Field label="Date" error={errors.date}>
        <input
          type="date"
          className={inputCls}
          value={date}
          max={today}
          min={planStart}
          aria-invalid={errors.date ? true : undefined}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>

      <Field label="Note" error={errors.note}>
        <textarea
          className={inputCls}
          rows={2}
          maxLength={600}
          value={note}
          aria-invalid={errors.note ? true : undefined}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>

      <div className="sticky -bottom-8 z-10 -mx-5 flex gap-2 border-t border-slate-200 bg-white px-5 pb-8 pt-3">
        {editing && (
          <Button variant="danger" onClick={() => void remove()}>
            Delete
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={!minutesSet || busy}>
          Save
        </Button>
      </div>
    </form>
  )
}

const SECTIONS_ORDER = ['QA', 'DILR', 'VARC'] as const satisfies readonly Section[]

export function LogSessionSheet({
  editId,
  onClose,
}: {
  editId: string | null
  onClose: () => void
}) {
  const app = useAppState()
  const topics = useTopics()
  const sessions = useSessions()
  const settings = useSettings()
  const ready = app && topics && sessions && settings
  const editing = editId && sessions ? (sessions.find((s) => s.id === editId) ?? null) : null

  return (
    <Sheet open title={editId ? 'Edit session' : 'Log session'} onClose={onClose}>
      {!ready ? (
        <Loading />
      ) : editId && !editing ? (
        <p role="alert" className="text-sm text-red-700">
          Session not found
        </p>
      ) : (
        <Form
          app={app}
          planStart={settings.planStart}
          topics={topics}
          editing={editing}
          onClose={onClose}
        />
      )}
    </Sheet>
  )
}
