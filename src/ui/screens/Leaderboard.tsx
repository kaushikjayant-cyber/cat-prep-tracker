import { useState } from 'react'
import { Link } from 'react-router'
import { Check, LogOut, RefreshCw, ShieldCheck, Trophy, X } from 'lucide-react'
import { useToday } from '../../data/hooks'
import { weekStart as weekStartOf } from '../../domain/dates'
import {
  rankMocks,
  rankOverall,
  rankWeekly,
  validateDisplayName,
  type LeaderboardRow,
  type Ranked,
} from '../../domain/leaderboard'
import { useLeaderboard } from '../../leaderboard/useLeaderboard'
import { Button, Card, Field, Loading, ScreenTitle, inputCls } from '../components/ui'

const serif = 'font-[family-name:var(--font-display)]'
const TOP = 20

const SHARED = [
  'The display name you choose',
  "This week's score",
  'Your overall score (the average of your weekly scores)',
  'Full mock scores: best, latest, best percentile and how many you have taken',
]
const NOT_SHARED = [
  'Your email address or account',
  'Your sessions, notes, topics or plan',
  'Sectional mock results',
]

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <Card>
      <Trophy size={22} className="mb-3 text-indigo-600" aria-hidden />
      <h2 className={`${serif} text-xl font-semibold`}>{title}</h2>
      {children}
    </Card>
  )
}

function JoinCard({
  onJoin,
}: {
  onJoin: (name: string) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const problem = name.trim() === '' ? null : validateDisplayName(name)
  const canJoin = name.trim() !== '' && problem === null && !busy

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canJoin) return
    setBusy(true)
    setServerError(null)
    const r = await onJoin(name.trim())
    setBusy(false)
    if (!r.ok) setServerError(r.error)
  }

  return (
    <Card>
      <Trophy size={22} className="mb-3 text-indigo-600" aria-hidden />
      <h2 className={`${serif} text-xl font-semibold`}>Join the public leaderboard</h2>
      <p className="mt-1 text-slate-600">
        Optional. Everyone who joins can see the board, and you can leave at any time.
      </p>
      <h3 className="mt-4 text-sm font-semibold text-slate-800">What will be shared</h3>
      <ul className="mt-1 space-y-1">
        {SHARED.map((t) => (
          <li key={t} className="flex gap-2 text-sm text-slate-700">
            <Check size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-sm font-semibold text-slate-800">What will not be shared</h3>
      <ul className="mt-1 space-y-1">
        {NOT_SHARED.map((t) => (
          <li key={t} className="flex gap-2 text-sm text-slate-700">
            <X size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-500">
        Scores are worked out on your device, so treat the board as a friendly challenge.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <Field
          label="Display name"
          error={problem ?? serverError ?? undefined}
          hint="3 to 20 characters. Letters, numbers, spaces, dots, dashes and underscores. Not your email."
        >
          <input
            className={inputCls}
            value={name}
            maxLength={40}
            autoComplete="nickname"
            aria-invalid={problem !== null || serverError !== null}
            onChange={(e) => {
              setName(e.target.value)
              setServerError(null)
            }}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={!canJoin}>
          {busy ? 'Joining…' : 'Join leaderboard'}
        </Button>
      </form>
    </Card>
  )
}

type Tab = 'week' | 'overall' | 'mocks'
const TABS: { id: Tab; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'overall', label: 'Overall' },
  { id: 'mocks', label: 'Mocks' },
]

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function valueOf(tab: Tab, r: LeaderboardRow): { main: string; sub: string } {
  if (tab === 'week') return { main: r.week_score.toFixed(1), sub: '' }
  if (tab === 'overall')
    return { main: r.overall_score.toFixed(1), sub: plural(r.weeks_counted, 'week') }
  const bits = [plural(r.mocks_taken, 'mock')]
  if (r.best_mock_percentile != null) bits.unshift(`${r.best_mock_percentile}%ile`)
  return { main: String(r.best_mock_score), sub: bits.join(' · ') }
}

function BoardRow({ r, tab }: { r: Ranked<LeaderboardRow>; tab: Tab }) {
  const v = valueOf(tab, r)
  return (
    <li
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
        r.is_me ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white'
      }`}
    >
      <span className="w-7 shrink-0 text-center text-base font-semibold text-slate-500 tabular-nums">
        {r.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold">{r.display_name}</span>
          {r.is_me && (
            <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">
              You
            </span>
          )}
        </span>
        {v.sub && <span className="block truncate text-xs text-slate-500">{v.sub}</span>}
      </span>
      <span className={`${serif} shrink-0 text-xl font-semibold tabular-nums`}>{v.main}</span>
    </li>
  )
}

function Board({ rows, weekStart }: { rows: LeaderboardRow[]; weekStart: string }) {
  const [tab, setTab] = useState<Tab>('week')
  const ranked =
    tab === 'week'
      ? rankWeekly(rows, weekStart)
      : tab === 'overall'
        ? rankOverall(rows)
        : rankMocks(rows)
  const top = ranked.slice(0, TOP)
  const meIndex = ranked.findIndex((r) => r.is_me)
  const pinned = meIndex >= TOP ? ranked[meIndex] : undefined

  return (
    <>
      <div
        role="tablist"
        aria-label="Leaderboard view"
        className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 rounded-lg px-2 text-sm font-semibold transition-colors ${
              tab === t.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {ranked.length === 0 ? (
        <Card className="text-center">
          <h2 className={`${serif} text-xl font-semibold`}>Be the first on the board</h2>
          <p className="mt-1 text-slate-600">
            {tab === 'mocks'
              ? 'Log a full mock test and it will show up here.'
              : 'Scores appear here as soon as people join and log some study.'}
          </p>
        </Card>
      ) : (
        <ol className="space-y-2" aria-label="Rankings">
          {top.map((r) => (
            <BoardRow key={r.display_name} r={r} tab={tab} />
          ))}
        </ol>
      )}
      {pinned && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
            Your position
          </p>
          <ol>
            <BoardRow r={pinned} tab={tab} />
          </ol>
        </div>
      )}
    </>
  )
}

function Joined({ lb }: { lb: ReturnType<typeof useLeaderboard> }) {
  const today = useToday()
  const [confirming, setConfirming] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)

  async function leave() {
    setLeaving(true)
    setLeaveError(null)
    const r = await lb.leave()
    setLeaving(false)
    if (r.ok) setConfirming(false)
    else setLeaveError(r.error)
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm text-slate-500" aria-live="polite">
          {lb.fetchedAt
            ? `Updated ${lb.fetchedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
            : lb.loading
              ? 'Loading…'
              : ''}
        </p>
        <Button
          variant="secondary"
          className="shrink-0"
          disabled={lb.loading}
          onClick={() => void lb.refresh()}
        >
          <span className="flex items-center gap-2">
            <RefreshCw size={16} className={lb.loading ? 'animate-spin' : ''} aria-hidden />
            Refresh
          </span>
        </Button>
      </div>
      {lb.error && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {lb.error}
        </p>
      )}
      <Board rows={lb.rows} weekStart={weekStartOf(today)} />

      <Card className="mt-6">
        <h2 className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={18} className="text-emerald-600" aria-hidden />
          You are on the board{lb.name ? ` as ${lb.name}` : ''}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Your scores update automatically while you are signed in.
        </p>
        {confirming ? (
          <div className="mt-3">
            <p className="text-sm text-slate-700">
              This removes your name and scores from the leaderboard for everyone. You can join
              again later.
            </p>
            {leaveError && (
              <p role="alert" className="mt-2 text-sm text-red-600">
                {leaveError}
              </p>
            )}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Button variant="danger" disabled={leaving} onClick={() => void leave()}>
                {leaving ? 'Removing…' : 'Yes, remove me'}
              </Button>
              <Button variant="secondary" disabled={leaving} onClick={() => setConfirming(false)}>
                Keep me on the board
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" className="mt-3" onClick={() => setConfirming(true)}>
            <span className="flex items-center gap-2">
              <LogOut size={16} aria-hidden />
              Leave leaderboard
            </span>
          </Button>
        )}
      </Card>
    </>
  )
}

export default function Leaderboard() {
  const lb = useLeaderboard()
  let body: React.ReactNode
  if (lb.checking) body = <Loading />
  else if (lb.state === 'not-configured')
    body = (
      <Message title="The leaderboard is not set up yet">
        <p className="mt-1 text-slate-600">
          It needs an online account, which has not been set up for this app.
        </p>
      </Message>
    )
  else if (lb.state === 'signed-out')
    body = (
      <Message title="Sign in on Account to join">
        <p className="mt-1 mb-4 text-slate-600">
          The leaderboard is optional and needs a free account so each name belongs to one person.
        </p>
        <Link
          to="/account"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-base font-semibold text-white hover:bg-indigo-700"
        >
          Go to Account
        </Link>
      </Message>
    )
  else if (lb.state === 'not-joined') body = <JoinCard onJoin={lb.join} />
  else body = <Joined lb={lb} />

  return (
    <>
      <ScreenTitle>Leaderboard</ScreenTitle>
      {body}
    </>
  )
}
