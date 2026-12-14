import { describe, expect, it, vi } from 'vitest'
import type { LeaderboardEntry } from '../domain/leaderboard'
import { createLeaderboardService, META_JOINED, META_NAME, NAME_TAKEN } from './service'

const entry: LeaderboardEntry = {
  weekStart: '2026-12-14',
  weekScore: 71.5,
  overallScore: 66.2,
  weeksCounted: 4,
  mocksTaken: 2,
  bestMockScore: 120,
  latestMockScore: 110,
  bestMockPercentile: 91.25,
}

function memoryStore() {
  const m = new Map<string, unknown>()
  return {
    m,
    getMeta: async <T>(k: string) => m.get(k) as T | undefined,
    setMeta: async (k: string, v: unknown) => void m.set(k, v),
  }
}

/** A chainable fake: every builder method returns itself and awaiting it yields `result`. */
function fakeClient(result: unknown) {
  const calls: { method: string; args: unknown[] }[] = []
  const chain: Record<string, unknown> = {}
  for (const method of ['upsert', 'update', 'delete', 'select', 'eq', 'order', 'limit']) {
    chain[method] = (...args: unknown[]) => {
      calls.push({ method, args })
      return chain
    }
  }
  chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)).then(res, rej)
  const from = vi.fn(() => chain)
  return { client: { from } as never, from, calls }
}

describe('join', () => {
  it('upserts on owner_id with only the shared fields and stores opt-in', async () => {
    const { client, from, calls } = fakeClient({ error: null })
    const store = memoryStore()
    const r = await createLeaderboardService(client, 'u1', store).join('  Asha  ', entry)
    expect(r).toEqual({ ok: true })
    expect(from).toHaveBeenCalledWith('leaderboard')
    const up = calls.find((c) => c.method === 'upsert')!
    expect(up.args[0]).toEqual({
      owner_id: 'u1',
      display_name: 'Asha',
      week_start: '2026-12-14',
      week_score: 71.5,
      overall_score: 66.2,
      weeks_counted: 4,
      mocks_taken: 2,
      best_mock_score: 120,
      latest_mock_score: 110,
      best_mock_percentile: 91.25,
    })
    expect(up.args[1]).toEqual({ onConflict: 'owner_id' })
    expect(store.m.get(META_JOINED)).toBe(true)
    expect(store.m.get(META_NAME)).toBe('Asha')
  })

  it('maps a unique violation to a friendly message and does not store opt-in', async () => {
    const { client } = fakeClient({ error: { code: '23505', message: 'duplicate key' } })
    const store = memoryStore()
    const r = await createLeaderboardService(client, 'u1', store).join('Asha', entry)
    expect(r).toEqual({ ok: false, error: NAME_TAKEN })
    expect(NAME_TAKEN).toBe('That name is taken, try another')
    expect(store.m.get(META_JOINED)).toBeUndefined()
  })

  it('maps other errors and thrown errors to a message', async () => {
    const a = fakeClient({ error: { code: '500', message: 'boom' } })
    const r1 = await createLeaderboardService(a.client, 'u1', memoryStore()).join('Asha', entry)
    expect(r1.ok).toBe(false)
    const b = fakeClient(new Error('offline'))
    const r2 = await createLeaderboardService(b.client, 'u1', memoryStore()).join('Asha', entry)
    expect(r2).toEqual({ ok: false, error: 'offline' })
  })
})

describe('publish', () => {
  it('updates only your own row and reports ok', async () => {
    const { client, calls } = fakeClient({ data: [{ owner_id: 'u1' }], error: null })
    const r = await createLeaderboardService(client, 'u1', memoryStore()).publish(entry)
    expect(r).toEqual({ ok: true })
    expect(calls.find((c) => c.method === 'eq')!.args).toEqual(['owner_id', 'u1'])
    const upd = calls.find((c) => c.method === 'update')!.args[0] as Record<string, unknown>
    expect(upd).not.toHaveProperty('display_name')
    expect(upd).not.toHaveProperty('owner_id')
  })

  it('reports not-on-board when no row was updated', async () => {
    const { client } = fakeClient({ data: [], error: null })
    expect(await createLeaderboardService(client, 'u1', memoryStore()).publish(entry)).toEqual({
      ok: false,
      reason: 'not-on-board',
    })
  })

  it('never throws', async () => {
    const e1 = fakeClient({ data: null, error: { message: 'denied' } })
    expect(await createLeaderboardService(e1.client, 'u1', memoryStore()).publish(entry)).toEqual({
      ok: false,
      reason: 'denied',
    })
    const e2 = fakeClient(new Error('network down'))
    expect(await createLeaderboardService(e2.client, 'u1', memoryStore()).publish(entry)).toEqual({
      ok: false,
      reason: 'network down',
    })
  })
})

describe('leave', () => {
  it('deletes your row and clears the opt-in', async () => {
    const { client, calls } = fakeClient({ error: null })
    const store = memoryStore()
    store.m.set(META_JOINED, true)
    store.m.set(META_NAME, 'Asha')
    const r = await createLeaderboardService(client, 'u1', store).leave()
    expect(r).toEqual({ ok: true })
    expect(calls.map((c) => c.method)).toEqual(['delete', 'eq'])
    expect(calls[1]!.args).toEqual(['owner_id', 'u1'])
    expect(store.m.get(META_JOINED)).toBe(false)
    expect(store.m.get(META_NAME)).toBe('')
  })

  it('keeps the opt-in when the delete fails', async () => {
    const { client } = fakeClient({ error: { message: 'x' } })
    const store = memoryStore()
    store.m.set(META_JOINED, true)
    const r = await createLeaderboardService(client, 'u1', store).leave()
    expect(r.ok).toBe(false)
    expect(store.m.get(META_JOINED)).toBe(true)
  })
})

describe('fetchBoard', () => {
  it('reads the public view, not the base table', async () => {
    const rows = [{ display_name: 'Asha', is_me: false }]
    const { client, from } = fakeClient({ data: rows, error: null })
    const r = await createLeaderboardService(client, 'u1', memoryStore()).fetchBoard()
    expect(from).toHaveBeenCalledWith('leaderboard_public')
    expect(r).toEqual({ ok: true, rows })
  })

  it('returns an error result instead of throwing', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'nope' } })
    const r = await createLeaderboardService(client, 'u1', memoryStore()).fetchBoard()
    expect(r.ok).toBe(false)
  })
})

describe('getLocal', () => {
  it('defaults to not joined', async () => {
    const { client } = fakeClient({})
    expect(await createLeaderboardService(client, 'u1', memoryStore()).getLocal()).toEqual({
      joined: false,
      name: '',
    })
  })
})
