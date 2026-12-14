import { inputCls } from '../components/ui'

export function Segmented<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string
  options: readonly T[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={legend}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{legend}</span>
      <div className="flex gap-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={`min-h-11 flex-1 rounded-lg border px-2 text-sm font-medium ${
              value === o
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Number input with - / + buttons. Value is kept as a string so "" can mean "not entered". */
export function Stepper({
  id,
  label,
  value,
  onChange,
  error,
  min = 0,
  max = 300,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  min?: number
  max?: number
}) {
  const n = value.trim() === '' ? NaN : Number(value)
  const step = (d: number) => {
    const base = Number.isFinite(n) ? n : 0
    onChange(String(Math.min(max, Math.max(min, base + d))))
  }
  const btn = 'min-h-11 min-w-11 rounded-lg border border-slate-300 bg-white text-lg font-medium'
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={btn}
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={() => step(-1)}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputCls} min-w-0 text-center`}
        />
        <button
          type="button"
          className={btn}
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
      {error && (
        <span role="alert" className="mt-1 block text-sm text-red-600">
          {error}
        </span>
      )}
    </div>
  )
}
