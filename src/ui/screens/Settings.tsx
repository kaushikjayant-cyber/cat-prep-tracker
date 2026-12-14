import { useState } from 'react'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { createBackupIO, backupFilename } from '../../data/backup-io'
import { useDeadlines, useMeta, usePlanWeeks, useSettings, useToday } from '../../data/hooks'
import { daysBetween, toLocalDate } from '../../domain/dates'
import { buildIcs, icsFingerprint } from '../../domain/ics'
import { parseBackup } from '../../domain/backup'
import type { Settings as SettingsRecord } from '../../domain/types'
import { Button, Card, Loading, ScreenTitle } from '../components/ui'
import { useToast } from '../components/Toast'
import { SetupFields, toFormValues, useSetupForm } from './SetupFields'

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new Error('Could not read the file'))
    r.readAsText(file)
  })
}

const COUNT_LABELS: [string, string][] = [
  ['topics', 'topics'],
  ['sessions', 'sessions'],
  ['stageEvents', 'stage events'],
  ['mocks', 'mocks'],
  ['deadlines', 'deadlines'],
  ['planWeeks', 'plan weeks'],
]

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong'
}

function PlanSection({ settings }: { settings: SettingsRecord }) {
  const today = useToday()
  const toast = useToast()
  const form = useSetupForm(
    toFormValues({
      examDate: settings.examDate,
      planStart: settings.planStart,
      weekdayMinutes: settings.weekdayMinutes,
      saturdayMinutes: settings.saturdayMinutes,
      sundayMinutes: settings.sundayMinutes,
      weekdaySlot: settings.weekdaySlot,
      weekendSlot: settings.weekendSlot,
      streak: settings.streak,
    }),
    today,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    form.markSubmitted()
    if (!form.parsed.success) return
    setSaving(true)
    setError(null)
    try {
      await planStore.rerunSetup(form.parsed.data, today)
      toast.show('Plan updated: future weeks regenerated')
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Plan & hours">
      <form onSubmit={(e) => void save(e)} noValidate className="space-y-4">
        <SetupFields form={form} planStartReadOnly />
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </form>
      <h3 className="mb-1 mt-4 text-sm font-medium text-slate-700">Phases</h3>
      <ul className="space-y-1 text-sm text-slate-700">
        {settings.phases.map((p) => (
          <li key={p.id}>
            {p.name}: {p.from} to {p.to}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function CalendarSection({ settings }: { settings: SettingsRecord }) {
  const plan = usePlanWeeks()
  const deadlines = useDeadlines()
  const stored = useMeta<string>('lastIcsFingerprint')
  const [error, setError] = useState<string | null>(null)

  const current = plan && deadlines ? icsFingerprint({ plan, deadlines, settings }) : undefined

  async function exportIcs() {
    setError(null)
    try {
      const [p, d, s] = await Promise.all([
        repo.listPlanWeeks(),
        repo.listDeadlines(),
        repo.getSettings(),
      ])
      if (!s) return
      const input = { plan: p, deadlines: d, settings: s }
      download('cat-study-plan.ics', buildIcs(input), 'text/calendar')
      await repo.setMeta('lastIcsFingerprint', icsFingerprint(input))
    } catch (err) {
      setError(errMsg(err))
    }
  }

  return (
    <Card title="Calendar" className="mt-4">
      <Button variant="secondary" onClick={() => void exportIcs()}>
        Download calendar file (.ics)
      </Button>
      {stored === undefined || current === undefined ? null : stored === null ? (
        <p className="mt-2 text-sm text-slate-600">Not exported yet</p>
      ) : stored !== current ? (
        <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Plan changed since last export
        </p>
      ) : (
        <p className="mt-2 text-sm text-slate-600">Calendar file is up to date</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </Card>
  )
}

function BackupSection() {
  const today = useToday()
  const toast = useToast()
  const lastBackupAt = useMeta<string>('lastBackupAt')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ json: string; counts: Record<string, number> } | null>(
    null,
  )

  const days =
    lastBackupAt == null
      ? null
      : Math.max(0, daysBetween(toLocalDate(new Date(lastBackupAt)), today))

  async function exportBackup() {
    setError(null)
    try {
      const json = await createBackupIO(repo).exportJson()
      download(backupFilename(today), json, 'application/json')
      toast.show('Backup downloaded')
    } catch (err) {
      setError(errMsg(err))
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    setError(null)
    setPending(null)
    if (!file) return
    try {
      const json = await readText(file)
      const parsed = parseBackup(json)
      if (!parsed.ok) {
        setError(parsed.reason)
        return
      }
      setPending({ json, counts: parsed.counts })
    } catch (err) {
      setError(errMsg(err))
    }
  }

  async function confirmRestore() {
    if (!pending) return
    try {
      const res = await createBackupIO(repo).restoreFromJson(pending.json)
      if (!res.ok) {
        setError(res.reason)
        return
      }
      setPending(null)
      toast.show('Backup restored')
    } catch (err) {
      setError(errMsg(err))
    }
  }

  return (
    <Card title="Backup" className="mt-4">
      <p className="mb-2 text-sm text-slate-600">
        {days === null
          ? 'No backup yet'
          : `Last backup: ${days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} ago`}`}
      </p>
      <Button variant="secondary" onClick={() => void exportBackup()}>
        Export backup
      </Button>
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Restore from file</span>
        <input
          type="file"
          accept=".json,application/json"
          className="block min-h-11 w-full text-sm"
          onChange={(e) => void onFile(e)}
        />
      </label>
      {pending && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            This will replace all data on this device with:{' '}
            {COUNT_LABELS.map(([k, label]) => `${pending.counts[k] ?? 0} ${label}`).join(', ')}
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant="danger" onClick={() => void confirmRestore()}>
              Confirm
            </Button>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </Card>
  )
}

function ReplanSection() {
  const today = useToday()
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    setError(null)
    try {
      setText(await planStore.replanNow(today))
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Re-plan" className="mt-4">
      <Button variant="secondary" disabled={busy} onClick={() => void run()}>
        Re-plan now
      </Button>
      {text && <p className="mt-2 text-sm text-slate-700">{text}</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </Card>
  )
}

export default function Settings() {
  const settings = useSettings()
  if (!settings) return <Loading />
  return (
    <div className="pb-4">
      <ScreenTitle>Settings</ScreenTitle>
      <PlanSection key={settings.updatedAt} settings={settings} />
      <CalendarSection settings={settings} />
      <BackupSection />
      <ReplanSection />
    </div>
  )
}
