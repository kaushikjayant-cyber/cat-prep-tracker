import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../data/db'
import { SyncProvider } from '../../sync/SyncProvider'
import type { FirstSyncAnalysis, SyncEngine } from '../../sync/sync'
import Account from './Account'

const counts = (sessions: number) => ({
  settings: 1,
  topics: 0,
  customTopics: 0,
  stageEvents: 0,
  sessions,
  mocks: 0,
  deadlines: 0,
  planWeeks: 0,
})

function fakeClient(opts: { email?: string | null; upsert?: ReturnType<typeof vi.fn> } = {}) {
  const email = opts.email ?? null
  const session = email ? { user: { id: 'u1', email } } : null
  const upsert = opts.upsert ?? vi.fn().mockResolvedValue({ error: null })
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({}),
    },
    from: vi.fn(() => ({
      select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
      upsert,
    })),
  }
  return { client: client as never, raw: client, upsert }
}

function fakeEngine(analysis: FirstSyncAnalysis) {
  const engine = {
    analyseFirstSync: vi.fn().mockResolvedValue(analysis),
    applyFirstSyncChoice: vi.fn().mockResolvedValue({ ok: true, pushed: 0, pulled: 0 }),
    sync: vi.fn().mockResolvedValue({ ok: true, pushed: 0, pulled: 0 }),
    pendingCount: vi.fn().mockResolvedValue(0),
    getLastSyncAt: vi.fn().mockResolvedValue(null),
    onOutboxChange: vi.fn(() => () => {}),
  }
  return engine as unknown as SyncEngine & typeof engine
}

function renderAccount(client: unknown, engine?: SyncEngine) {
  return render(
    <MemoryRouter>
      <SyncProvider client={client as never} createEngine={engine ? () => engine : undefined}>
        <Account />
      </SyncProvider>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await db.setSyncEnabled(false)
})

describe('Account screen', () => {
  it('shows "not set up" when there is no client', () => {
    renderAccount(null)
    expect(screen.getByText('Sync is not set up yet')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('signed out: email form, then a check-your-email confirmation', async () => {
    const { client, raw } = fakeClient()
    renderAccount(client)
    await userEvent.type(await screen.findByLabelText('Email'), 'me@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Send sign-in link' }))
    expect(await screen.findByText('Check your email')).toBeInTheDocument()
    expect(raw.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'me@example.com',
      options: { emailRedirectTo: `${window.location.origin}/account` },
    })
    expect(screen.queryByRole('switch', { name: /Daily nudge/ })).toBeNull()
  })

  it('first sync "ask": nothing applied until a choice is made', async () => {
    const { client } = fakeClient({ email: 'me@example.com' })
    const engine = fakeEngine({ local: counts(12), remote: counts(40), scenario: 'ask' })
    renderAccount(client, engine)
    await userEvent.click(await screen.findByRole('switch', { name: 'Sync across my devices' }))
    expect(
      await screen.findByText(/This device has 12 sessions, your account has 40 sessions/),
    ).toBeInTheDocument()
    expect(engine.applyFirstSyncChoice).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: "Use my account's data" }))
    await waitFor(() => expect(engine.applyFirstSyncChoice).toHaveBeenCalledWith('use-remote'))
    expect(engine.applyFirstSyncChoice).toHaveBeenCalledTimes(1)
  })

  it('first sync "ask": upload choice', async () => {
    const { client } = fakeClient({ email: 'me@example.com' })
    const engine = fakeEngine({ local: counts(12), remote: counts(40), scenario: 'ask' })
    renderAccount(client, engine)
    await userEvent.click(await screen.findByRole('switch', { name: 'Sync across my devices' }))
    await userEvent.click(await screen.findByRole('button', { name: "Upload this device's data" }))
    await waitFor(() => expect(engine.applyFirstSyncChoice).toHaveBeenCalledWith('upload-local'))
  })

  it('notification toggle writes to notification_prefs', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const { client, raw } = fakeClient({ email: 'me@example.com', upsert })
    renderAccount(client, fakeEngine({ local: counts(0), remote: counts(0), scenario: 'nothing' }))
    const toggle = await screen.findByRole('switch', { name: 'Sunday report' })
    await waitFor(() => expect(toggle).toBeEnabled())
    await userEvent.click(toggle)
    expect(raw.from).toHaveBeenCalledWith('notification_prefs')
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ owner_id: 'u1', weekly: false }),
      { onConflict: 'owner_id' },
    )
  })
})
