import { useMemo, useState } from 'react'
import {
  LOW_MINUTES_WARNING,
  fieldErrors,
  lowMinutesWarning,
  settingsInputSchema,
  weeklyMinutes,
} from '../../domain/validation'
import type { SettingsInput } from '../../domain/validation'
import type { LocalDate } from '../../domain/types'
import { Field, inputCls } from '../components/ui'

/** String-valued form state so an emptied number input is never silently 0. */
export interface SetupFormValues {
  examDate: string
  planStart: string
  weekdayMinutes: string
  saturdayMinutes: string
  sundayMinutes: string
  weekdaySlot: string
  weekendSlot: string
  streakWeekday: string
  streakWeekend: string
}

export function toFormValues(i: SettingsInput): SetupFormValues {
  return {
    examDate: i.examDate,
    planStart: i.planStart,
    weekdayMinutes: String(i.weekdayMinutes),
    saturdayMinutes: String(i.saturdayMinutes),
    sundayMinutes: String(i.sundayMinutes),
    weekdaySlot: i.weekdaySlot,
    weekendSlot: i.weekendSlot,
    streakWeekday: String(i.streak.weekdayMinutes),
    streakWeekend: String(i.streak.weekendMinutes),
  }
}

/** Empty or non-numeric text becomes NaN, which validation rejects (never 0). */
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

function rawInput(v: SetupFormValues) {
  return {
    examDate: v.examDate,
    planStart: v.planStart,
    weekdayMinutes: num(v.weekdayMinutes),
    saturdayMinutes: num(v.saturdayMinutes),
    sundayMinutes: num(v.sundayMinutes),
    weekdaySlot: v.weekdaySlot,
    weekendSlot: v.weekendSlot,
    streak: { weekdayMinutes: num(v.streakWeekday), weekendMinutes: num(v.streakWeekend) },
  }
}

const ERROR_KEY: Record<keyof SetupFormValues, string> = {
  examDate: 'examDate',
  planStart: 'planStart',
  weekdayMinutes: 'weekdayMinutes',
  saturdayMinutes: 'saturdayMinutes',
  sundayMinutes: 'sundayMinutes',
  weekdaySlot: 'weekdaySlot',
  weekendSlot: 'weekendSlot',
  streakWeekday: 'streak.weekdayMinutes',
  streakWeekend: 'streak.weekendMinutes',
}

export function useSetupForm(initial: SetupFormValues, today: LocalDate) {
  const [values, setValues] = useState(initial)
  const [touched, setTouched] = useState<Partial<Record<keyof SetupFormValues, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)

  const result = useMemo(() => {
    const raw = rawInput(values)
    const parsed = settingsInputSchema(today).safeParse(raw)
    return {
      raw,
      parsed,
      errors: parsed.success ? ({} as Record<string, string>) : fieldErrors(parsed.error),
    }
  }, [values, today])

  const visibleError = (k: keyof SetupFormValues) =>
    submitted || touched[k] ? result.errors[ERROR_KEY[k]] : undefined

  const weekly = {
    weekdayMinutes: result.raw.weekdayMinutes,
    saturdayMinutes: result.raw.saturdayMinutes,
    sundayMinutes: result.raw.sundayMinutes,
  }
  const totalsKnown = Object.values(weekly).every((n) => Number.isFinite(n))

  return {
    values,
    setValue: (k: keyof SetupFormValues, v: string) => setValues((p) => ({ ...p, [k]: v })),
    touch: (k: keyof SetupFormValues) => setTouched((p) => ({ ...p, [k]: true })),
    markSubmitted: () => setSubmitted(true),
    visibleError,
    parsed: result.parsed,
    weeklyMinutes: totalsKnown ? weeklyMinutes(weekly) : null,
    lowWarning: totalsKnown && lowMinutesWarning(weekly),
  }
}

type Form = ReturnType<typeof useSetupForm>

export function WeeklySummary({ form }: { form: Form }) {
  return (
    <div className="space-y-2">
      {form.weeklyMinutes !== null && (
        <p className="text-sm text-slate-700">
          Total per week: {(form.weeklyMinutes / 60).toFixed(1)} hours ({form.weeklyMinutes} min)
        </p>
      )}
      {form.lowWarning && (
        <p
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {LOW_MINUTES_WARNING}
        </p>
      )}
    </div>
  )
}

export function SetupFields({
  form,
  planStartReadOnly = false,
}: {
  form: Form
  planStartReadOnly?: boolean
}) {
  const numberField = (k: keyof SetupFormValues, label: string, hint?: string) => (
    <Field label={label} error={form.visibleError(k)} hint={hint}>
      <input
        type="number"
        inputMode="numeric"
        className={inputCls}
        value={form.values[k]}
        aria-invalid={form.visibleError(k) ? true : undefined}
        onChange={(e) => form.setValue(k, e.target.value)}
        onBlur={() => form.touch(k)}
      />
    </Field>
  )
  const timeField = (k: keyof SetupFormValues, label: string) => (
    <Field label={label} error={form.visibleError(k)} hint="When you plan to start studying">
      <input
        type="time"
        className={inputCls}
        value={form.values[k]}
        aria-invalid={form.visibleError(k) ? true : undefined}
        onChange={(e) => form.setValue(k, e.target.value)}
        onBlur={() => form.touch(k)}
      />
    </Field>
  )
  return (
    <div className="space-y-3">
      <Field label="Exam date" error={form.visibleError('examDate')}>
        <input
          type="date"
          className={inputCls}
          value={form.values.examDate}
          aria-invalid={form.visibleError('examDate') ? true : undefined}
          onChange={(e) => form.setValue('examDate', e.target.value)}
          onBlur={() => form.touch('examDate')}
        />
      </Field>
      {planStartReadOnly ? (
        <p className="text-sm text-slate-700">
          Plan start: <span className="font-medium">{form.values.planStart}</span> (fixed)
        </p>
      ) : (
        <Field
          label="Plan start"
          error={form.visibleError('planStart')}
          hint="Snaps to that week's Monday"
        >
          <input
            type="date"
            className={inputCls}
            value={form.values.planStart}
            aria-invalid={form.visibleError('planStart') ? true : undefined}
            onChange={(e) => form.setValue('planStart', e.target.value)}
            onBlur={() => form.touch('planStart')}
          />
        </Field>
      )}
      <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
          Study minutes per day
        </legend>
        <div className="grid grid-cols-3 gap-2 [&_label>span:first-child]:text-xs">
          {numberField('weekdayMinutes', 'Weekday minutes')}
          {numberField('saturdayMinutes', 'Saturday minutes')}
          {numberField('sundayMinutes', 'Sunday minutes')}
        </div>
        <WeeklySummary form={form} />
      </fieldset>
      <fieldset className="rounded-2xl border border-slate-200 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
          When you start
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {timeField('weekdaySlot', 'Weekday study time')}
          {timeField('weekendSlot', 'Weekend study time')}
        </div>
      </fieldset>
      <fieldset className="rounded-2xl border border-slate-200 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
          Keep the streak alive
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {numberField('streakWeekday', 'Streak threshold, weekday (min)')}
          {numberField('streakWeekend', 'Streak threshold, weekend (min)')}
        </div>
      </fieldset>
    </div>
  )
}
