import { useEffect, useState } from 'react'
import { BellRing, CloudOff, Mail, Smartphone } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSync } from '../../sync/SyncProvider'
import { describeSync, SyncStatusPill } from '../components/SyncStatus'
import {
  disablePush,
  enablePush,
  hasPushSubscription,
  isPushSupported,
  needsHomeScreenInstall,
} from '../../sync/push'
import type { FirstSyncAnalysis, SyncCounts } from '../../sync/sync'
import { Button, Card, Field, ScreenTitle, inputCls } from '../components/ui'

const serif = 'font-[family-name:var(--font-display)]'

function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-indigo-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[1.375rem]' : 'left-0.5'
        }`}
      />
    </button>
  )
}

function SignedOut() {
  const sync = useSync()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSending(true)
    setError(null)
    const r = await sync.signInWithEmail(email.trim())
    setSending(false)
    if (r.ok) setSent(true)
    else setError(r.error ?? 'Could not send the link')
  }

  if (sent) {
    return (
      <Card>
        <Mail size={22} className="mb-3 text-indigo-600" aria-hidden />
        <h2 className={`${serif} text-xl font-semibold`}>Check your email</h2>
        <p className="mt-1 text-slate-600">
          We sent a sign-in link to <strong>{email}</strong>. Open it on this device to finish.
        </p>
        <Button variant="ghost" className="mt-3 -ml-4" onClick={() => setSent(false)}>
          Use a different email
        </Button>
      </Card>
    )
  }
  return (
    <Card>
      <h2 className={`${serif} text-xl font-semibold`}>Keep your progress on every device</h2>
      <p className="mt-1 mb-4 text-slate-600">
        Sign in with your email and your sessions, mocks and plan follow you from phone to laptop.
        No password needed.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email" error={error ?? undefined}>
          <input
            type="email"
            required
            autoComplete="email"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={sending || email.trim() === ''}>
          {sending ? 'Sending…' : 'Send sign-in link'}
        </Button>
      </form>
    </Card>
  )
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const summary = (c: SyncCounts) => plural(c.sessions, 'session')

function FirstSyncDialog({ info }: { info: FirstSyncAnalysis }) {
  const sync = useSync()
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-sync-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="first-sync-title" className={`${serif} text-xl font-semibold`}>
          Which data should we keep?
        </h2>
        <p className="mt-1 text-slate-600">
          This device has {summary(info.local)}, your account has {summary(info.remote)}. Nothing is
          changed until you choose.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <Button
              className="w-full"
              disabled={sync.busy}
              onClick={() => void sync.chooseFirstSync('use-remote')}
            >
              Use my account's data
            </Button>
            <p className="mt-1 text-sm text-slate-500">Replaces what is on this device.</p>
          </div>
          <div>
            <Button
              variant="secondary"
              className="w-full"
              disabled={sync.busy}
              onClick={() => void sync.chooseFirstSync('upload-local')}
            >
              Upload this device's data
            </Button>
            <p className="mt-1 text-sm text-slate-500">Replaces what is in your account.</p>
          </div>
        </div>
        <Button
          variant="ghost"
          className="mt-3 w-full"
          disabled={sync.busy}
          onClick={sync.dismissFirstSync}
        >
          Not now
        </Button>
      </div>
    </div>
  )
}

function SyncCard() {
  const sync = useSync()
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm text-slate-500">Signed in as</div>
          <div className="truncate font-medium">{sync.session}</div>
        </div>
        <SyncStatusPill status={sync.status} />
      </div>
      <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
        <div>
          <div className="font-medium">Sync across my devices</div>
          <div className="text-sm text-slate-500">
            {sync.enabled ? describeSync(sync.status) : 'Off. Your data stays on this device only.'}
          </div>
        </div>
        <Switch
          label="Sync across my devices"
          checked={sync.enabled}
          disabled={sync.busy}
          onChange={(v) => void (v ? sync.enable() : sync.disable())}
        />
      </div>
      {sync.error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {sync.error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        {sync.enabled && (
          <Button variant="secondary" onClick={() => void sync.syncNow()}>
            Sync now
          </Button>
        )}
        <Button variant="ghost" onClick={() => void sync.signOut()}>
          Sign out
        </Button>
      </div>
    </Card>
  )
}

interface Prefs {
  nudge: boolean
  weekly: boolean
  deadline: boolean
  behind: boolean
  quiet_start: string
  quiet_end: string
  tz: string
}

const DEFAULT_PREFS = (): Prefs => ({
  nudge: true,
  weekly: true,
  deadline: true,
  behind: true,
  quiet_start: '22:30',
  quiet_end: '07:30',
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
})

const TYPES: { key: 'nudge' | 'weekly' | 'deadline' | 'behind'; label: string; hint: string }[] = [
  { key: 'nudge', label: 'Daily nudge, 8 pm', hint: 'If today is short of your streak goal' },
  { key: 'weekly', label: 'Sunday report', hint: 'Your week against last week' },
  { key: 'deadline', label: 'Deadline alerts', hint: 'Three days before, and on the day' },
  {
    key: 'behind',
    label: 'Behind-pace nudge',
    hint: 'Wednesday evening, only when you are behind',
  },
]

function Notifications({ client, userId }: { client: SupabaseClient; userId: string | null }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [deviceOn, setDeviceOn] = useState(false)
  const [working, setWorking] = useState(false)
  const iosInstall = needsHomeScreenInstall()
  const supported = isPushSupported()

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await client.from('notification_prefs').select('*').maybeSingle()
      if (cancelled) return
      if (data) setPrefs((p) => ({ ...p, ...(data as Partial<Prefs>) }))
      setLoaded(true)
    })()
    void hasPushSubscription().then((v) => !cancelled && setDeviceOn(v))
    return () => {
      cancelled = true
    }
  }, [client])

  async function save(patch: Partial<Prefs>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    const row = userId ? { owner_id: userId, ...next } : next
    const { error } = await client
      .from('notification_prefs')
      .upsert(row, { onConflict: 'owner_id' })
    setMessage(error ? `Could not save: ${error.message}` : null)
  }

  async function toggleDevice() {
    setWorking(true)
    const r = deviceOn ? await disablePush(client) : await enablePush(client)
    setWorking(false)
    if (r.ok) {
      setDeviceOn(!deviceOn)
      setMessage(null)
    } else setMessage(r.reason ?? 'Could not change notifications')
  }

  return (
    <Card title="Notifications">
      {iosInstall ? (
        <div className="flex gap-3 text-slate-700">
          <Smartphone size={20} className="mt-0.5 shrink-0 text-indigo-600" aria-hidden />
          <p>On iPhone, add this app to your Home Screen first, then turn notifications on.</p>
        </div>
      ) : !supported ? (
        <div className="flex gap-3 text-slate-700">
          <CloudOff size={20} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
          <p>This browser can't show notifications.</p>
        </div>
      ) : (
        <>
          <Button
            variant={deviceOn ? 'secondary' : 'primary'}
            className="flex w-full items-center justify-center gap-2"
            disabled={working}
            onClick={() => void toggleDevice()}
          >
            <BellRing size={18} aria-hidden />
            {deviceOn
              ? 'Turn off notifications on this device'
              : 'Turn on notifications on this device'}
          </Button>
        </>
      )}

      <ul className="mt-4 divide-y divide-slate-200">
        {TYPES.map((t) => (
          <li key={t.key} className="flex items-center justify-between gap-4 py-3">
            <div>
              <div className="font-medium">{t.label}</div>
              <div className="text-sm text-slate-500">{t.hint}</div>
            </div>
            <Switch
              label={t.label}
              checked={prefs[t.key]}
              disabled={!loaded}
              onChange={(v) => void save({ [t.key]: v })}
            />
          </li>
        ))}
      </ul>

      <div className="mt-2 grid grid-cols-2 gap-3">
        <Field label="Quiet from">
          <input
            type="time"
            className={inputCls}
            value={prefs.quiet_start}
            onChange={(e) => void save({ quiet_start: e.target.value })}
          />
        </Field>
        <Field label="Quiet until">
          <input
            type="time"
            className={inputCls}
            value={prefs.quiet_end}
            onChange={(e) => void save({ quiet_end: e.target.value })}
          />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Time zone">
          <input
            type="text"
            className={inputCls}
            value={prefs.tz}
            onChange={(e) => setPrefs({ ...prefs, tz: e.target.value })}
            onBlur={(e) => void save({ tz: e.target.value.trim() || DEFAULT_PREFS().tz })}
          />
        </Field>
      </div>
      {message && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {message}
        </p>
      )}
    </Card>
  )
}

export default function Account() {
  const sync = useSync()
  return (
    <>
      <ScreenTitle>Account & sync</ScreenTitle>
      <div className="space-y-4">
        {!sync.configured ? (
          <Card>
            <div className="flex gap-3">
              <CloudOff size={20} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
              <div>
                <p className="font-medium">Sync is not set up yet</p>
                <p className="mt-1 text-slate-600">
                  Everything you log is saved on this device. Syncing between devices will appear
                  here once it is switched on.
                </p>
              </div>
            </div>
          </Card>
        ) : !sync.ready ? null : sync.session === null ? (
          <SignedOut />
        ) : (
          <>
            <SyncCard />
            {sync.client && <Notifications client={sync.client} userId={sync.userId} />}
          </>
        )}
      </div>
      {sync.firstSync && <FirstSyncDialog info={sync.firstSync} />}
    </>
  )
}
