import { CatDB, TABLE_NAMES, type TableName } from '../data/db'
import { createRepo, type Repo } from '../data/repo'
import { seedTopics } from '../domain/syllabus-seed'
import { baseRecord } from '../domain/ids'
import type { PlanWeek, Session, Settings } from '../domain/types'
import { startAutoSync, createSyncEngine, type SyncEngine } from './sync'
import type { RemoteRow, RemotePulledRow, RemoteStore } from './remote'

/** In-memory remote: overwrites on upsert (like the real table) and stamps a monotonic server time. */
class FakeRemote implements RemoteStore {
  rows = new Map<TableName, Map<string, RemotePulledRow>>()
  clock = 0
  failNext = false
  upsertCalls: { table: TableName; n: number }[] = []
  private t(table: TableName) {
    if (!this.rows.has(table)) this.rows.set(table, new Map())
    return this.rows.get(table)!
  }
  async upsert(table: TableName, rows: RemoteRow[]) {
    if (this.failNext) {
      this.failNext = false
      throw new Error('network down')
    }
    this.upsertCalls.push({ table, n: rows.length })
    for (const r of rows) {
      this.clock += 1
      this.t(table).set(r.id, {
        ...r,
        serverUpdatedAt: new Date(1_800_000_000_000 + this.clock * 1000).toISOString(),
      })
    }
  }
  async pull(table: TableName, since: string | null) {
    return [...this.t(table).values()]
      .filter((r) => !since || r.serverUpdatedAt > since)
      .sort((a, b) => a.serverUpdatedAt.localeCompare(b.serverUpdatedAt))
  }
}

const dbs: CatDB[] = []
async function device(remote: RemoteStore, opts: { enabled?: boolean; name?: string } = {}) {
  const db = new CatDB(opts.name ?? `test-${Math.random()}`)
  dbs.push(db)
  await db.open()
  if (opts.enabled !== false) await db.setSyncEnabled(true)
  return { db, repo: createRepo(db), engine: createSyncEngine({ db, remote }) }
}
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close()
    await d.delete()
  }
})

const sess = (over: Partial<Session> = {}) => ({
  date: '2026-12-14',
  section: 'QA' as const,
  topicId: null,
  type: 'Practice' as const,
  minutes: 45,
  attempted: 10,
  correct: 7,
  note: '',
  ...over,
})
const settingsInput = (): Omit<Settings, 'id' | 'createdAt' | 'updatedAt' | 'deleted'> => ({
  examDate: '2027-11-28',
  planStart: '2026-12-14',
  weekdayMinutes: 120,
  saturdayMinutes: 240,
  sundayMinutes: 240,
  weekdaySlot: '20:00',
  weekendSlot: '09:00',
  phases: [],
  streak: { weekdayMinutes: 60, weekendMinutes: 120 },
})
const sleep = (ms = 5) => new Promise((r) => setTimeout(r, ms))

describe('outbox capture', () => {
  it('queues nothing when sync is disabled', async () => {
    const { db, repo } = await device(new FakeRemote(), { enabled: false })
    await repo.addTopics(seedTopics())
    await repo.logSession(sess())
    await repo.saveSettings(settingsInput())
    expect(await db.outbox.count()).toBe(0)
  })

  it('queues every repo write kind in the same transaction', async () => {
    const { db, repo } = await device(new FakeRemote())
    await repo.addTopics(seedTopics().slice(0, 2))
    const first = (await repo.listTopics())[0]!
    await db.outbox.clear()
    await repo.setStage(first.id, 2, '2026-12-14')
    expect((await db.outbox.toArray()).map((e) => e.table).sort()).toEqual([
      'stageEvents',
      'topics',
    ])
    await db.outbox.clear()
    const s = await repo.logSession(sess())
    await repo.updateSession(s.id, { minutes: 50 })
    await repo.softDelete('sessions', s.id)
    await repo.restore('sessions', s.id)
    await repo.saveSettings(settingsInput())
    await repo.addCustomTopic({ section: 'QA', group: 'g', name: 'n', estimateHours: 1 })
    expect(new Set((await db.outbox.toArray()).map((e) => e.table))).toEqual(
      new Set(['sessions', 'settings', 'topics']),
    )
    await db.outbox.clear()
    await repo.replacePlanWeeks('2026-12-14', [planWeek('2026-12-14')])
    expect((await db.outbox.toArray()).every((e) => e.table === 'planWeeks')).toBe(true)
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('rolls the outbox back with a failed transaction', async () => {
    const { db, repo } = await device(new FakeRemote())
    await repo.logSession(sess({ minutes: 900 }))
    await db.outbox.clear()
    await expect(repo.logSession(sess({ minutes: 100 }))).rejects.toThrow()
    expect(await db.outbox.count()).toBe(0)
  })

  it('survives reopening the database', async () => {
    const remote = new FakeRemote()
    const name = `test-${Math.random()}`
    const a = await device(remote, { name })
    await a.repo.logSession(sess())
    a.db.close()
    const b = await device(remote, { enabled: false, name })
    expect(b.db.isSyncEnabled()).toBe(true) // flag restored from meta
    expect(await b.db.outbox.count()).toBe(1)
    expect((await b.engine.sync()).ok).toBe(true)
    expect(await b.db.outbox.count()).toBe(0)
    expect(remote.rows.get('sessions')!.size).toBe(1)
  })

  it('restore from backup enqueues everything', async () => {
    const remote = new FakeRemote()
    const a = await device(remote, { enabled: false })
    await a.repo.addTopics(seedTopics().slice(0, 3))
    await a.repo.logSession(sess())
    const data = await a.repo.readAll()
    const b = await device(remote)
    await b.repo.replaceAll(data)
    const ids = new Set((await b.db.outbox.toArray()).map((e) => `${e.table}:${e.id}`))
    for (const t of TABLE_NAMES) {
      for (const r of data[t] as unknown as Record<string, string>[]) {
        expect(ids.has(`${t}:${t === 'planWeeks' ? r.weekStart : r.id}`)).toBe(true)
      }
    }
  })
})

describe('push', () => {
  it('batches by 200 and clears sent entries; skips rows that no longer exist', async () => {
    const remote = new FakeRemote()
    const { db, engine, repo } = await device(remote)
    await repo.addTopics(
      Array.from({ length: 450 }, (_, i) => ({
        ...seedTopics()[0]!,
        ...baseRecord(`t${i}`),
      })),
    )
    await db.outbox.add({ table: 'sessions', id: 'ghost' })
    const r = await engine.push()
    expect(r).toMatchObject({ ok: true, pushed: 450 })
    expect(remote.upsertCalls.map((c) => c.n)).toEqual([200, 200, 50])
    expect(await db.outbox.count()).toBe(0)
  })

  it('a failed push keeps the outbox and records the error; later success clears it', async () => {
    const remote = new FakeRemote()
    const { db, engine, repo } = await device(remote)
    await repo.logSession(sess())
    remote.failNext = true
    const r = await engine.push()
    expect(r).toEqual({ ok: false, error: 'network down' })
    expect(await db.outbox.count()).toBe(1)
    expect(await engine.getLastSyncError()).toBe('network down')
    expect((await engine.push()).ok).toBe(true)
    expect(await db.outbox.count()).toBe(0)
    expect(await engine.getLastSyncError()).toBeNull()
    expect(await engine.getLastSyncAt()).toBeTruthy()
  })
})

describe('two devices', () => {
  it('A41: offline session on one device and an edit on another both end up on both', async () => {
    const remote = new FakeRemote()
    const d1 = await device(remote)
    const d2 = await device(remote)
    const seeded = await d1.repo.logSession(sess({ note: 'seed' }))
    await d1.engine.sync()
    await d2.engine.sync()
    // d2 edits the existing session; d1 (offline) logs a new one.
    await d2.repo.updateSession(seeded.id, { note: 'edited on laptop' })
    const added = await d1.repo.logSession(sess({ date: '2026-12-15', note: 'phone' }))
    await d2.engine.sync()
    await d1.engine.sync()
    await d2.engine.sync()
    for (const d of [d1, d2]) {
      const list = await d.repo.listSessions()
      expect(list.map((s) => s.id).sort()).toEqual([seeded.id, added.id].sort())
      expect(list.find((s) => s.id === seeded.id)!.note).toBe('edited on laptop')
    }
  })

  it('A42: the later updatedAt wins on both sides, whichever syncs first', async () => {
    for (const order of ['later-first', 'earlier-first'] as const) {
      const remote = new FakeRemote()
      const d1 = await device(remote)
      const d2 = await device(remote)
      const s = await d1.repo.logSession(sess())
      await d1.engine.sync()
      await d2.engine.sync()
      await d1.repo.updateSession(s.id, { note: 'earlier' })
      await sleep(15)
      await d2.repo.updateSession(s.id, { note: 'later' })
      const [first, second] = order === 'later-first' ? [d2, d1] : [d1, d2]
      await first.engine.sync()
      await second.engine.sync()
      await first.engine.sync()
      await second.engine.sync()
      expect((await d1.repo.listSessions())[0]!.note).toBe('later')
      expect((await d2.repo.listSessions())[0]!.note).toBe('later')
    }
  })

  it('soft deletes sync', async () => {
    const remote = new FakeRemote()
    const d1 = await device(remote)
    const d2 = await device(remote)
    const s = await d1.repo.logSession(sess())
    await d1.engine.sync()
    await d2.engine.sync()
    expect(await d2.repo.listSessions()).toHaveLength(1)
    await sleep(5)
    await d1.repo.softDelete('sessions', s.id)
    await d1.engine.sync()
    await d2.engine.sync()
    expect(await d2.repo.listSessions()).toHaveLength(0)
    expect((await d2.db.sessions.get(s.id))!.deleted).toBe(true)
  })

  it('pulled rows are not re-enqueued', async () => {
    const remote = new FakeRemote()
    const d1 = await device(remote)
    const d2 = await device(remote)
    await d1.repo.addTopics(seedTopics().slice(0, 5))
    await d1.repo.logSession(sess())
    await d1.engine.sync()
    expect((await d2.engine.pull()).ok).toBe(true)
    expect(await d2.repo.listSessions()).toHaveLength(1)
    expect(await d2.db.outbox.count()).toBe(0)
  })

  it('clock skew: a slow-clock device is still pulled via the server cursor', async () => {
    const remote = new FakeRemote()
    const d1 = await device(remote)
    const d2 = await device(remote)
    const fresh = await d1.repo.logSession(sess({ note: 'fresh' }))
    await d1.engine.sync()
    await d2.engine.sync() // d2 cursor now at fresh's server time
    // d1's clock is a day behind: a record with an old updatedAt arrives later on the server.
    const old = '2020-01-01T00:00:00.000Z'
    await d1.db.sessions.put({ ...baseRecord('slow', old), ...sess({ date: '2026-12-16' }) })
    await d1.db.outbox.add({ table: 'sessions', id: 'slow' })
    await d1.engine.sync()
    await d2.engine.sync()
    expect((await d2.repo.listSessions()).map((s) => s.id).sort()).toEqual(
      [fresh.id, 'slow'].sort(),
    )
  })

  it('plan week removal propagates as a tombstone', async () => {
    const remote = new FakeRemote()
    const d1 = await device(remote)
    const d2 = await device(remote)
    await d1.repo.replacePlanWeeks('2026-12-14', [planWeek('2026-12-14'), planWeek('2026-12-21')])
    await d1.engine.sync()
    await d2.engine.sync()
    expect(await d2.repo.listPlanWeeks()).toHaveLength(2)
    await sleep(5)
    await d1.repo.replacePlanWeeks('2026-12-21', [])
    await d1.engine.sync()
    await d2.engine.sync()
    expect((await d2.repo.listPlanWeeks()).map((w) => w.weekStart)).toEqual(['2026-12-14'])
  })
})

describe('first sign-in (A43)', () => {
  it('nothing / upload-local / use-remote / ask are detected, and analysis changes nothing', async () => {
    const remote = new FakeRemote()
    const empty = await device(remote, { enabled: false })
    expect((await empty.engine.analyseFirstSync()).scenario).toBe('nothing')

    const withData = await device(remote, { enabled: false })
    await withData.repo.logSession(sess())
    const a = await withData.engine.analyseFirstSync()
    expect(a.scenario).toBe('upload-local')
    expect(a.local.sessions).toBe(1)
    expect([...remote.rows.values()].every((m) => m.size === 0)).toBe(true)

    await withData.engine.applyFirstSyncChoice('upload-local')
    expect((await empty.engine.analyseFirstSync()).scenario).toBe('use-remote')
    expect((await withData.engine.analyseFirstSync()).scenario).toBe('ask')

    const other = await device(remote, { enabled: false })
    await other.repo.logSession(sess({ note: 'local only' }))
    const before = await other.repo.listSessions()
    const ask = await other.engine.analyseFirstSync()
    expect(ask.scenario).toBe('ask')
    expect(ask.remote.sessions).toBe(1)
    expect(await other.repo.listSessions()).toEqual(before)
    expect(other.db.isSyncEnabled()).toBe(false)
    expect(await other.db.outbox.count()).toBe(0)
  })

  it('upload-local replaces the remote, including its remote-only rows', async () => {
    const remote = new FakeRemote()
    const acct = await device(remote)
    const old = await acct.repo.logSession(sess({ note: 'remote only' }))
    await acct.engine.sync()
    const local = await device(remote, { enabled: false })
    const mine = await local.repo.logSession(sess({ note: 'mine', date: '2026-12-20' }))
    const r = await local.engine.applyFirstSyncChoice('upload-local')
    expect(r.ok).toBe(true)
    expect(local.db.isSyncEnabled()).toBe(true)
    expect(remote.rows.get('sessions')!.get(mine.id)!.deleted).toBe(false)
    expect(remote.rows.get('sessions')!.get(old.id)!.deleted).toBe(true)
    await acct.engine.sync()
    expect((await acct.repo.listSessions()).map((s) => s.id)).toEqual([mine.id])
    expect((await local.repo.listSessions()).map((s) => s.id)).toEqual([mine.id])
  })

  it('use-remote clears local data and loads the account without queueing', async () => {
    const remote = new FakeRemote()
    const acct = await device(remote)
    const theirs = await acct.repo.logSession(sess({ note: 'theirs' }))
    await acct.repo.saveSettings(settingsInput())
    await acct.engine.sync()
    const local = await device(remote, { enabled: false })
    await local.repo.logSession(sess({ note: 'discard me', date: '2026-12-22' }))
    const r = await local.engine.applyFirstSyncChoice('use-remote')
    expect(r.ok).toBe(true)
    expect((await local.repo.listSessions()).map((s) => s.id)).toEqual([theirs.id])
    expect(await local.repo.getSettings()).toBeTruthy()
    expect(await local.db.outbox.count()).toBe(0)
  })
})

describe('auto sync', () => {
  const flush = () => sleep(30)
  const target = () => new EventTarget()

  it('syncs on start and on outbox change (debounced), and reports status', async () => {
    const remote = new FakeRemote()
    const { repo, engine } = await device(remote)
    await repo.logSession(sess())
    const stop = startAutoSync(engine, { debounceMs: 10, target: target(), isOnline: () => true })
    await flush()
    expect(stop.getStatus()).toMatchObject({ state: 'idle', pending: 0 })
    expect(stop.getStatus().lastSyncAt).toBeTruthy()
    await repo.logSession(sess({ date: '2026-12-15' }))
    await repo.logSession(sess({ date: '2026-12-16' }))
    expect(stop.getStatus().pending).toBeGreaterThanOrEqual(0)
    await flush()
    expect(remote.rows.get('sessions')!.size).toBe(3)
    expect(stop.getStatus().pending).toBe(0)
    stop()
  })

  it('does not attempt while offline, then syncs on the online event', async () => {
    const remote = new FakeRemote()
    const { repo, engine } = await device(remote)
    await repo.logSession(sess())
    let online = false
    const t = target()
    const stop = startAutoSync(engine, { debounceMs: 10, target: t, isOnline: () => online })
    await flush()
    expect(stop.getStatus()).toMatchObject({ state: 'offline', pending: 1 })
    expect(remote.upsertCalls).toHaveLength(0)
    online = true
    t.dispatchEvent(new Event('online'))
    await flush()
    expect(stop.getStatus()).toMatchObject({ state: 'idle', pending: 0 })
    stop()
  })

  it('shows an error state when sync fails', async () => {
    const remote = new FakeRemote()
    const { repo, engine } = await device(remote)
    await repo.logSession(sess())
    remote.failNext = true
    const stop = startAutoSync(engine, { debounceMs: 10, target: target(), isOnline: () => true })
    await flush()
    expect(stop.getStatus()).toMatchObject({ state: 'error', error: 'network down', pending: 1 })
    stop()
  })
})

function planWeek(weekStart: string): PlanWeek {
  return {
    weekStart,
    phaseId: 1,
    days: [],
    assignments: [],
    dueTopicIds: [],
    mockDays: [],
    updatedAt: new Date().toISOString(),
  }
}

// keep the import used for type clarity in helper signatures
export type _E = SyncEngine
export type _R = Repo
