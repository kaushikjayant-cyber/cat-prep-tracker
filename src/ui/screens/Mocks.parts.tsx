import { useState } from 'react'
import { Button, Field, inputCls } from '../components/ui'
import { fieldErrors, mockInputSchema } from '../../domain/validation'
import type { Mock, MockSection, Section } from '../../domain/types'
import type { LocalDate } from '../../domain/types'

interface RowState {
  attempted: string
  correct: string
  wrong: string
  score: string
}
const EMPTY_ROW: RowState = { attempted: '', correct: '', wrong: '', score: '' }
const SECTION_ORDER: Section[] = ['QA', 'DILR', 'VARC']

interface FormState {
  date: string
  name: string
  kind: 'Full' | 'Sectional'
  sectionPick: Section
  rows: Record<Section, RowState>
  overallScore: string
  percentile: string
  note: string
}

const str = (n: number) => String(n)

function initial(mock: Mock | null, today: LocalDate): FormState {
  const rows = { QA: EMPTY_ROW, DILR: EMPTY_ROW, VARC: EMPTY_ROW } as Record<Section, RowState>
  if (mock) {
    for (const s of mock.sections) {
      rows[s.section] = {
        attempted: str(s.attempted),
        correct: str(s.correct),
        wrong: str(s.wrong),
        score: str(s.score),
      }
    }
  }
  return {
    date: mock?.date ?? today,
    name: mock?.name ?? '',
    kind: mock?.kind ?? 'Full',
    sectionPick: mock?.kind === 'Sectional' ? (mock.sections[0]?.section ?? 'QA') : 'QA',
    rows,
    overallScore: mock ? str(mock.overallScore) : '',
    percentile: mock?.percentile != null ? str(mock.percentile) : '',
    note: mock?.note ?? '',
  }
}

const num = (s: string): number | undefined => (s.trim() === '' ? undefined : Number(s))

export function MockForm({
  mock,
  today,
  onSave,
  onCancel,
}: {
  mock: Mock | null
  today: LocalDate
  onSave: (input: {
    date: string
    name: string
    kind: 'Full' | 'Sectional'
    sections: MockSection[]
    overallScore: number
    percentile: number | null
    note: string
  }) => Promise<void>
  onCancel: () => void
}) {
  const [f, setF] = useState<FormState>(() => initial(mock, today))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }))
  const setRow = (s: Section, k: keyof RowState, v: string) =>
    setF((p) => ({ ...p, rows: { ...p.rows, [s]: { ...p.rows[s], [k]: v } } }))

  const activeSections: Section[] = f.kind === 'Full' ? SECTION_ORDER : [f.sectionPick]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const candidate = {
      date: f.date,
      name: f.name,
      kind: f.kind,
      sections: activeSections.map((s) => ({
        section: s,
        attempted: num(f.rows[s].attempted),
        correct: num(f.rows[s].correct),
        wrong: num(f.rows[s].wrong),
        score: num(f.rows[s].score),
      })),
      overallScore: num(f.overallScore),
      percentile: f.percentile.trim() === '' ? null : Number(f.percentile),
      note: f.note,
    }
    const parsed = mockInputSchema(today).safeParse(candidate)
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
      <Field label="Date" error={errors.date}>
        <input
          type="date"
          className={inputCls}
          value={f.date}
          max={today}
          aria-invalid={!!errors.date}
          onChange={(e) => set('date', e.target.value)}
        />
      </Field>
      <Field label="Name" error={errors.name}>
        <input
          className={inputCls}
          value={f.name}
          aria-invalid={!!errors.name}
          onChange={(e) => set('name', e.target.value)}
        />
      </Field>
      <Field label="Kind" error={errors.kind}>
        <select
          className={inputCls}
          value={f.kind}
          onChange={(e) => set('kind', e.target.value as 'Full' | 'Sectional')}
        >
          <option value="Full">Full</option>
          <option value="Sectional">Sectional</option>
        </select>
      </Field>
      {f.kind === 'Sectional' && (
        <Field label="Section">
          <select
            className={inputCls}
            value={f.sectionPick}
            onChange={(e) => set('sectionPick', e.target.value as Section)}
          >
            {SECTION_ORDER.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
      )}
      {errors.sections && (
        <p role="alert" className="text-sm text-red-600">
          {errors.sections}
        </p>
      )}
      {activeSections.map((s, i) => {
        const err = (k: string) => errors[`sections.${i}.${k}`]
        const cell = (k: keyof RowState, label: string) => (
          <Field label={`${s} ${label}`} error={err(k)}>
            <input
              type="number"
              inputMode="decimal"
              className={inputCls}
              value={f.rows[s][k]}
              aria-invalid={!!err(k)}
              onChange={(e) => setRow(s, k, e.target.value)}
            />
          </Field>
        )
        return (
          <fieldset key={s} className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">{s}</legend>
            <div className="grid grid-cols-2 gap-2">
              {cell('attempted', 'attempted')}
              {cell('correct', 'correct')}
              {cell('wrong', 'wrong')}
              {cell('score', 'score')}
            </div>
          </fieldset>
        )
      })}
      <Field label="Overall score" error={errors.overallScore}>
        <input
          type="number"
          inputMode="decimal"
          className={inputCls}
          value={f.overallScore}
          aria-invalid={!!errors.overallScore}
          onChange={(e) => set('overallScore', e.target.value)}
        />
      </Field>
      <Field
        label="Percentile (optional)"
        error={errors.percentile}
        hint="Up to 2 decimals, 0 to 100"
      >
        <input
          type="number"
          inputMode="decimal"
          step="any"
          className={inputCls}
          value={f.percentile}
          aria-invalid={!!errors.percentile}
          onChange={(e) => set('percentile', e.target.value)}
        />
      </Field>
      {f.kind === 'Full' && f.percentile.trim() === '' && (
        <p className="text-sm text-slate-600">
          Add the percentile to include it in your weekly score
        </p>
      )}
      <Field label="Note (optional)" error={errors.note}>
        <textarea
          className={inputCls}
          rows={2}
          value={f.note}
          onChange={(e) => set('note', e.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="flex-1">
          Save mock
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
