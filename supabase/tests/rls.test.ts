/**
 * RLS integration tests (plan T27, spec A39 and A40). Skipped unless all three env vars are set.
 *
 * Run against the local stack:
 *   supabase start            # then apply migrations 0001..0004 (non-.down) to the local db, e.g.
 *                             #   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/migrations/0001_init.sql
 *                             # or simply: DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres supabase/apply-migrations.sh
 *                             # (the CLI auto-applies only <timestamp>_name.sql files, so these 000N names are applied by hand)
 *   eval "$(supabase status -o env | sed 's/^API_URL/SUPABASE_URL/; s/^ANON_KEY/SUPABASE_ANON_KEY/; s/^SERVICE_ROLE_KEY/SUPABASE_SERVICE_ROLE_KEY/')"
 *   export SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY
 *   npx vitest run --config supabase/vitest.config.ts
 *
 * The service-role key is used only to create and delete the two throwaway test users.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const enabled = Boolean(url && anonKey && serviceKey)

// table name -> id column
const TABLES = {
  sessions: 'id',
  topics: 'id',
  mocks: 'id',
  deadlines: 'id',
  plan_weeks: 'week_start',
  settings: 'id',
  stage_events: 'id',
} as const
type Table = keyof typeof TABLES
const TABLE_LIST = Object.keys(TABLES) as Table[]

const run = Math.random().toString(36).slice(2, 10)
const PASSWORD = `pw-${run}-Aa1!x`

function client(key: string): SupabaseClient {
  return createClient(url as string, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

describe.skipIf(!enabled)('RLS (A39, A40)', () => {
  let admin: SupabaseClient
  let anon: SupabaseClient
  let a: SupabaseClient
  let b: SupabaseClient
  let aId = ''
  let bId = ''
  const rowId = (t: Table, who: 'a' | 'b') => `${t}-${who}-${run}`

  async function makeUser(label: string) {
    const email = `rls-${label}-${run}@example.test`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    })
    if (error || !data.user) throw error ?? new Error('createUser failed')
    const c = client(anonKey as string)
    const signed = await c.auth.signInWithPassword({ email, password: PASSWORD })
    if (signed.error) throw signed.error
    return { c, id: data.user.id }
  }

  const rec = (t: Table, who: 'a' | 'b', owner?: string) => ({
    [TABLES[t]]: rowId(t, who),
    ...(owner ? { owner_id: owner } : {}),
    data: { marker: `${who}-original` },
    updated_at: new Date().toISOString(),
    deleted: false,
  })

  beforeAll(async () => {
    admin = client(serviceKey as string)
    anon = client(anonKey as string)
    const ua = await makeUser('a')
    const ub = await makeUser('b')
    a = ua.c
    b = ub.c
    aId = ua.id
    bId = ub.id
    for (const t of TABLE_LIST) {
      const ra = await a.from(t).insert(rec(t, 'a'))
      expect(ra.error, `A insert ${t}`).toBeNull()
      const rb = await b.from(t).insert(rec(t, 'b'))
      expect(rb.error, `B insert ${t}`).toBeNull()
    }
  })

  afterAll(async () => {
    // Rows cascade-delete with the users.
    if (aId) await admin.auth.admin.deleteUser(aId)
    if (bId) await admin.auth.admin.deleteUser(bId)
  })

  describe('A39: user B cannot touch user A', () => {
    it.each(TABLE_LIST)('%s: select by id returns nothing', async (t) => {
      const { data, error } = await b.from(t).select('*').eq(TABLES[t], rowId(t, 'a'))
      expect(error).toBeNull()
      expect(data).toEqual([])
    })

    it.each(TABLE_LIST)('%s: update by id changes nothing', async (t) => {
      const { data, error } = await b
        .from(t)
        .update({ data: { marker: 'hacked' }, deleted: true })
        .eq(TABLES[t], rowId(t, 'a'))
        .select()
      expect(error).toBeNull()
      expect(data).toEqual([])
      const { data: mine } = await a.from(t).select('*').eq(TABLES[t], rowId(t, 'a'))
      expect(mine).toHaveLength(1)
      expect(mine?.[0]?.data).toEqual({ marker: 'a-original' })
      expect(mine?.[0]?.deleted).toBe(false)
    })

    it.each(TABLE_LIST)('%s: insert with owner_id = A is rejected', async (t) => {
      const { error } = await b
        .from(t)
        .insert({ ...rec(t, 'b', aId), [TABLES[t]]: `${t}-forged-${run}` })
      expect(error).not.toBeNull()
    })

    it.each(TABLE_LIST)("%s: upsert with owner_id = A and A's id is rejected", async (t) => {
      const { error } = await b.from(t).upsert(rec(t, 'a', aId))
      expect(error).not.toBeNull()
      const { data } = await a.from(t).select('*').eq(TABLES[t], rowId(t, 'a'))
      expect(data?.[0]?.data).toEqual({ marker: 'a-original' })
    })

    it.each(TABLE_LIST)("%s: upsert reusing A's id lands in B's own namespace only", async (t) => {
      // owner_id defaults to B, so (owner_id, id) differs from A's key: A's row stays untouched.
      const { error } = await b.from(t).upsert({ ...rec(t, 'a'), data: { marker: 'b-copy' } })
      expect(error).toBeNull()
      const { data: aRow } = await a.from(t).select('*').eq(TABLES[t], rowId(t, 'a'))
      expect(aRow).toHaveLength(1)
      expect(aRow?.[0]?.data).toEqual({ marker: 'a-original' })
      expect(aRow?.[0]?.owner_id).toBe(aId)
    })

    it.each(TABLE_LIST)("%s: B's own rows are unaffected and A's are invisible", async (t) => {
      const { data } = await b.from(t).select('*').eq('owner_id', bId)
      const own = data?.find((r) => r[TABLES[t]] === rowId(t, 'b'))
      expect(own?.data).toEqual({ marker: 'b-original' })
      const { data: all } = await b.from(t).select('owner_id')
      expect((all ?? []).every((r) => r.owner_id === bId)).toBe(true)
    })

    it('server_updated_at is set by the database, not the client', async () => {
      const t: Table = 'sessions'
      const { data } = await a
        .from(t)
        .insert({
          ...rec(t, 'a'),
          id: `clock-${run}`,
          updated_at: '2000-01-01T00:00:00Z',
          server_updated_at: '2000-01-01T00:00:00Z',
        })
        .select('server_updated_at')
        .single()
      expect(new Date(data?.server_updated_at as string).getFullYear()).toBeGreaterThan(2020)
    })
  })

  describe('A40: not signed in, and no deletes', () => {
    it.each(TABLE_LIST)('%s: anon client gets no rows or a permission error', async (t) => {
      const { data, error } = await anon.from(t).select('*')
      expect(error !== null || (data ?? []).length === 0).toBe(true)
    })

    it.each(TABLE_LIST)('%s: anon insert is rejected', async (t) => {
      const { error } = await anon.from(t).insert(rec(t, 'a', aId))
      expect(error).not.toBeNull()
    })

    it.each(TABLE_LIST)('%s: owner delete is rejected and the row survives', async (t) => {
      const { data, error } = await a.from(t).delete().eq(TABLES[t], rowId(t, 'a')).select()
      expect(error !== null || (data ?? []).length === 0).toBe(true)
      const { data: still } = await a.from(t).select('*').eq(TABLES[t], rowId(t, 'a'))
      expect(still).toHaveLength(1)
    })
  })

  describe('0001: stale-write guard (last-write-wins by updated_at)', () => {
    const t: Table = 'sessions'
    const id = () => `stale-${run}`
    const NEW_TS = '2030-01-02T00:00:00.000Z'
    const OLD_TS = '2030-01-01T00:00:00.000Z'

    it('an update with an older updated_at does not change the row', async () => {
      const first = await a
        .from(t)
        .insert({ ...rec(t, 'a'), id: id(), data: { marker: 'newer' }, updated_at: NEW_TS })
      expect(first.error).toBeNull()
      const { data: before } = await a.from(t).select('*').eq('id', id()).single()

      const stale = await a
        .from(t)
        .update({ data: { marker: 'older' }, updated_at: OLD_TS })
        .eq('id', id())
        .select()
      expect(stale.error).toBeNull()
      expect(stale.data).toEqual([]) // trigger returned NULL: no row updated

      const up = await a
        .from(t)
        .upsert({ ...rec(t, 'a'), id: id(), data: { marker: 'older' }, updated_at: OLD_TS })
      expect(up.error).toBeNull()

      const { data: after } = await a.from(t).select('*').eq('id', id()).single()
      expect(after?.data).toEqual({ marker: 'newer' })
      expect(new Date(after?.updated_at as string).toISOString()).toBe(NEW_TS)
      // An ignored write must not bump the pull cursor either.
      expect(after?.server_updated_at).toBe(before?.server_updated_at)
    })

    it('an update with a newer updated_at is applied', async () => {
      const { data, error } = await a
        .from(t)
        .update({ data: { marker: 'newest' }, updated_at: '2030-01-03T00:00:00.000Z' })
        .eq('id', id())
        .select()
      expect(error).toBeNull()
      expect(data).toHaveLength(1)
      expect(data?.[0]?.data).toEqual({ marker: 'newest' })
    })
  })

  describe('0002: push tables', () => {
    const sub = (owner?: string) => ({
      ...(owner ? { owner_id: owner } : {}),
      endpoint: `https://push.example.test/${run}/a`,
      p256dh: 'p256dh-test',
      auth: 'auth-test',
    })

    beforeAll(async () => {
      const s = await a.from('push_subscriptions').insert(sub())
      expect(s.error, 'A insert push_subscriptions').toBeNull()
      const p = await a.from('notification_prefs').insert({ tz: 'Asia/Kolkata' })
      expect(p.error, 'A insert notification_prefs').toBeNull()
      // notification_log is written only by the service role (bypasses RLS).
      const l = await admin
        .from('notification_log')
        .insert({ owner_id: aId, type: 'nudge', key: `k-${run}`, local_date: '2030-01-01' })
      expect(l.error, 'service insert notification_log').toBeNull()
    })

    it('push_subscriptions: B cannot read A', async () => {
      const { data, error } = await b.from('push_subscriptions').select('*')
      expect(error).toBeNull()
      expect(data).toEqual([])
    })

    it('push_subscriptions: B cannot modify or delete A, and cannot insert as A', async () => {
      const upd = await b
        .from('push_subscriptions')
        .update({ auth: 'hacked' })
        .eq('endpoint', sub().endpoint)
        .select()
      expect(upd.error).toBeNull()
      expect(upd.data).toEqual([])
      const del = await b
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', sub().endpoint)
        .select()
      expect(del.data ?? []).toEqual([])
      const ins = await b.from('push_subscriptions').insert(sub(aId))
      expect(ins.error).not.toBeNull()
      const { data } = await a.from('push_subscriptions').select('*')
      expect(data).toHaveLength(1)
      expect(data?.[0]?.auth).toBe('auth-test')
    })

    it('notification_prefs: B cannot read or modify A', async () => {
      const read = await b.from('notification_prefs').select('*')
      expect(read.error).toBeNull()
      expect(read.data).toEqual([])
      const upd = await b
        .from('notification_prefs')
        .update({ tz: 'UTC', nudge: false })
        .eq('owner_id', aId)
        .select()
      expect(upd.error).toBeNull()
      expect(upd.data).toEqual([])
      const ins = await b.from('notification_prefs').insert({ owner_id: aId, tz: 'UTC' })
      expect(ins.error).not.toBeNull()
      const { data } = await a.from('notification_prefs').select('*')
      expect(data?.[0]?.tz).toBe('Asia/Kolkata')
    })

    it('notification_log: owner can select own rows, B sees none', async () => {
      const mine = await a.from('notification_log').select('*').eq('key', `k-${run}`)
      expect(mine.error).toBeNull()
      expect(mine.data).toHaveLength(1)
      const theirs = await b.from('notification_log').select('*')
      expect(theirs.error).toBeNull()
      expect(theirs.data).toEqual([])
    })

    it('notification_log: an authenticated client cannot insert, update or delete', async () => {
      const ins = await a
        .from('notification_log')
        .insert({ owner_id: aId, type: 'nudge', key: `forged-${run}`, local_date: '2030-01-01' })
      expect(ins.error).not.toBeNull()
      const upd = await a.from('notification_log').update({ key: 'x' }).eq('owner_id', aId).select()
      expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true)
      const del = await a.from('notification_log').delete().eq('owner_id', aId).select()
      expect(del.error !== null || (del.data ?? []).length === 0).toBe(true)
      const { data } = await admin.from('notification_log').select('key').eq('owner_id', aId)
      expect(data?.map((r) => r.key)).toEqual([`k-${run}`])
    })

    it('notification_log: the unique index rejects a repeat (at-most-once)', async () => {
      const dup = await admin
        .from('notification_log')
        .insert({ owner_id: aId, type: 'nudge', key: `k-${run}`, local_date: '2030-01-01' })
      expect(dup.error?.code).toBe('23505')
    })

    it('anon cannot read the push tables', async () => {
      for (const t of ['push_subscriptions', 'notification_prefs', 'notification_log']) {
        const { data, error } = await anon.from(t).select('*')
        expect(error !== null || (data ?? []).length === 0, t).toBe(true)
      }
    })
  })

  describe('0004: leaderboard', () => {
    const nameA = `Alpha ${run}`.slice(0, 20)
    const nameB = `Bravo ${run}`.slice(0, 20)
    const entry = (name: string, over: Record<string, unknown> = {}) => ({
      display_name: name,
      week_start: '2030-01-07',
      week_score: 71.5,
      overall_score: 66.2,
      weeks_counted: 4,
      mocks_taken: 2,
      best_mock_score: 120,
      latest_mock_score: 110,
      best_mock_percentile: 91.25,
      ...over,
    })

    beforeAll(async () => {
      const ra = await a.from('leaderboard').insert(entry(nameA))
      expect(ra.error, 'A insert leaderboard').toBeNull()
      const rb = await b.from('leaderboard').insert(entry(nameB))
      expect(rb.error, 'B insert leaderboard').toBeNull()
    })

    it('base table: B cannot read A', async () => {
      const { data, error } = await b.from('leaderboard').select('*').eq('owner_id', aId)
      expect(error).toBeNull()
      expect(data).toEqual([])
      const { data: all } = await b.from('leaderboard').select('owner_id')
      expect((all ?? []).every((r) => r.owner_id === bId)).toBe(true)
    })

    it('base table: B cannot update or delete A, and cannot insert as A', async () => {
      const upd = await b.from('leaderboard').update({ week_score: 1 }).eq('owner_id', aId).select()
      expect(upd.error).toBeNull()
      expect(upd.data).toEqual([])
      const del = await b.from('leaderboard').delete().eq('owner_id', aId).select()
      expect(del.data ?? []).toEqual([])
      const ins = await b.from('leaderboard').insert({ ...entry(`Forged ${run}`), owner_id: aId })
      expect(ins.error).not.toBeNull()
      const { data } = await a.from('leaderboard').select('*')
      expect(data).toHaveLength(1)
      expect(Number(data?.[0]?.week_score)).toBe(71.5)
    })

    it('view: both users can read it and it has no owner_id', async () => {
      for (const c of [a, b]) {
        const { data, error } = await c
          .from('leaderboard_public')
          .select('*')
          .in('display_name', [nameA, nameB])
        expect(error).toBeNull()
        expect(data).toHaveLength(2)
        for (const r of data ?? []) expect(Object.keys(r)).not.toContain('owner_id')
      }
      const asking = await a.from('leaderboard_public').select('owner_id')
      expect(asking.error).not.toBeNull()
    })

    it('view: is_me is true only on your own row', async () => {
      const { data } = await a
        .from('leaderboard_public')
        .select('display_name, is_me')
        .in('display_name', [nameA, nameB])
      const byName = Object.fromEntries((data ?? []).map((r) => [r.display_name, r.is_me]))
      expect(byName[nameA]).toBe(true)
      expect(byName[nameB]).toBe(false)
      const { data: asB } = await b
        .from('leaderboard_public')
        .select('display_name, is_me')
        .in('display_name', [nameA, nameB])
      const byNameB = Object.fromEntries((asB ?? []).map((r) => [r.display_name, r.is_me]))
      expect(byNameB[nameA]).toBe(false)
      expect(byNameB[nameB]).toBe(true)
    })

    it('anon cannot read the view or the table', async () => {
      for (const t of ['leaderboard_public', 'leaderboard']) {
        const { data, error } = await anon.from(t).select('*')
        expect(error !== null || (data ?? []).length === 0, t).toBe(true)
      }
    })

    it.each(['ab', 'x'.repeat(21), '_bad name', 'bad name_', 'bad<name>', 'tab\there'])(
      'rejects the display name %j',
      async (name) => {
        const { error } = await a
          .from('leaderboard')
          .update({ display_name: name })
          .eq('owner_id', aId)
        expect(error).not.toBeNull()
      },
    )

    it.each([
      ['week_score', 100.1],
      ['week_score', -0.1],
      ['overall_score', 101],
      ['overall_score', -1],
      ['best_mock_score', 301],
      ['latest_mock_score', -101],
      ['best_mock_percentile', 100.5],
      ['best_mock_percentile', -1],
      ['mocks_taken', 1001],
      ['mocks_taken', -1],
      ['weeks_counted', 201],
      ['weeks_counted', -1],
    ])('rejects %s = %s', async (col, value) => {
      const { error } = await a
        .from('leaderboard')
        .update({ [col]: value })
        .eq('owner_id', aId)
      expect(error).not.toBeNull()
    })

    it('rejects a duplicate display name, ignoring case', async () => {
      const { error } = await b
        .from('leaderboard')
        .update({ display_name: nameA.toUpperCase() })
        .eq('owner_id', bId)
      expect(error?.code).toBe('23505')
    })

    it('updated_at is set by the database on update', async () => {
      const { data: before } = await a.from('leaderboard').select('updated_at').single()
      await new Promise((r) => setTimeout(r, 20))
      const { data } = await a
        .from('leaderboard')
        .update({ week_score: 72, updated_at: '2000-01-01T00:00:00Z' })
        .eq('owner_id', aId)
        .select('updated_at')
        .single()
      expect(new Date(data?.updated_at as string).getTime()).toBeGreaterThan(
        new Date(before?.updated_at as string).getTime(),
      )
    })

    it('the owner can delete their own row', async () => {
      const { data, error } = await b.from('leaderboard').delete().eq('owner_id', bId).select()
      expect(error).toBeNull()
      expect(data).toHaveLength(1)
    })
  })
})
