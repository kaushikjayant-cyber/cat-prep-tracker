/**
 * Sync engine (plan T29, ADR 0001). Local-first: Dexie is the source of truth for the UI; local writes are
 * queued in `outbox` by src/data (table hooks) and pushed in batches; pulls follow the SERVER cursor
 * (server_updated_at, review amendment 2) and resolve conflicts per record by client updatedAt (last write wins).
 * May import src/data and src/domain; src/data never imports this directory.
 */
import Dexie from 'dexie'
import {
  TABLE_NAMES,
  suppressOutboxInCurrentTransaction,
  type CatDB,
  type TableName,
} from '../data/db'
import { nowIso } from '../domain/ids'
import type { RemoteRow, RemoteStore } from './remote'

export const PUSH_BATCH = 200

export type SyncResult = { ok: true; pushed: number; pulled: number } | { ok: false; error: string }

export type Cursor = Partial<Record<TableName, string>>

export interface SyncCounts {
  settings: number
  topics: number
  customTopics: number
  stageEvents: number
  sessions: number
  mocks: number
  deadlines: number
  planWeeks: number
}
export type FirstSyncScenario = 'upload-local' | 'use-remote' | 'ask' | 'nothing'
export interface FirstSyncAnalysis {
  local: SyncCounts
  remote: SyncCounts
  scenario: FirstSyncScenario
}
export type FirstSyncChoice = 'upload-local' | 'use-remote'

type Row = Record<string, unknown> & { updatedAt: string; deleted?: boolean }

const keyOf = (t: TableName, r: Row) => String(t === 'planWeeks' ? r.weekStart : r.id)
const ms = (iso: string) => Date.parse(iso)

const emptyCounts = (): SyncCounts => ({
  settings: 0,
  topics: 0,
  customTopics: 0,
  stageEvents: 0,
  sessions: 0,
  mocks: 0,
  deadlines: 0,
  planWeeks: 0,
})

/** "Has data" = settings, sessions, mocks, stage events or custom topics exist (spec A43, kept simple). */
export const hasData = (c: SyncCounts) =>
  c.settings + c.sessions + c.mocks + c.stageEvents + c.customTopics > 0

function countRows(table: TableName, rows: { data: unknown; deleted: boolean }[], c: SyncCounts) {
  for (const r of rows) {
    if (r.deleted) continue
    c[table] += 1
    if (table === 'topics' && (r.data as { custom?: boolean })?.custom) c.customTopics += 1
  }
}

export function scenarioFor(local: SyncCounts, remote: SyncCounts): FirstSyncScenario {
  const l = hasData(local)
  const r = hasData(remote)
  if (l && r) return 'ask'
  if (l) return 'upload-local'
  if (r) return 'use-remote'
  return 'nothing'
}

async function localCounts(db: CatDB): Promise<SyncCounts> {
  const c = emptyCounts()
  for (const t of TABLE_NAMES) {
    const rows = (await db.table(t).toArray()) as Row[]
    countRows(
      t,
      rows.map((r) => ({ data: r, deleted: r.deleted === true })),
      c,
    )
  }
  return c
}

/** Read-only: compares what is on this device with what is in the account. Changes nothing. */
export async function analyseFirstSync(db: CatDB, remote: RemoteStore): Promise<FirstSyncAnalysis> {
  const local = await localCounts(db)
  const rc = emptyCounts()
  for (const t of TABLE_NAMES) countRows(t, await remote.pull(t, null), rc)
  return { local, remote: rc, scenario: scenarioFor(local, rc) }
}

export interface SyncEngineOptions {
  db: CatDB
  remote: RemoteStore
  now?: () => string
}

export function createSyncEngine({ db, remote, now = nowIso }: SyncEngineOptions) {
  const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

  const getCursor = async (): Promise<Cursor> =>
    ((await db.meta.get('syncCursor'))?.value as Cursor | undefined) ?? {}
  const setCursor = (c: Cursor) => db.meta.put({ key: 'syncCursor', value: c })

  async function recordSuccess() {
    await db.transaction('rw', db.meta, async () => {
      await db.meta.put({ key: 'lastSyncAt', value: now() })
      await db.meta.put({ key: 'lastSyncError', value: null })
    })
  }
  const recordFailure = (e: unknown) =>
    db.meta.put({ key: 'lastSyncError', value: errMsg(e) }).catch(() => undefined)

  const toRemote = (t: TableName, r: Row): RemoteRow => ({
    id: keyOf(t, r),
    data: r,
    updatedAt: r.updatedAt,
    deleted: r.deleted === true,
  })

  async function pushInner(): Promise<number> {
    const entries = await db.outbox.toArray()
    if (entries.length === 0) return 0
    let pushed = 0
    const byTable = new Map<TableName, Set<string>>()
    for (const e of entries) {
      if (!byTable.has(e.table)) byTable.set(e.table, new Set())
      byTable.get(e.table)!.add(e.id)
    }
    for (const [table, ids] of byTable) {
      const rows: RemoteRow[] = []
      const idList = [...ids]
      const found = (await db.table(table).bulkGet(idList)) as (Row | undefined)[]
      found.forEach((row, i) => {
        if (row) rows.push(toRemote(table, row))
        else if (table === 'planWeeks') {
          // Plan weeks have no deleted flag; a removed week is sent as a tombstone.
          rows.push({
            id: idList[i]!,
            data: { weekStart: idList[i] },
            updatedAt: now(),
            deleted: true,
          })
        }
      })
      for (let i = 0; i < rows.length; i += PUSH_BATCH) {
        await remote.upsert(table, rows.slice(i, i + PUSH_BATCH))
      }
      pushed += rows.length
    }
    // Only the entries we read: anything queued while pushing stays for the next round.
    await db.outbox.bulkDelete(entries.map((e) => e.seq!))
    return pushed
  }

  async function pullInner(forceFull = false): Promise<number> {
    const cursor = forceFull ? {} : await getCursor()
    let applied = 0
    for (const table of TABLE_NAMES) {
      const rows = await remote.pull(table, cursor[table] ?? null)
      if (rows.length === 0) continue
      await db.transaction('rw', [db.table(table), db.outbox], async () => {
        suppressOutboxInCurrentTransaction(Dexie.currentTransaction)
        const t = db.table(table)
        // A row deleted locally with the deletion still queued must not be resurrected by an old remote copy.
        const pendingIds = new Set(
          (await db.outbox.where('table').equals(table).toArray()).map((e) => e.id),
        )
        const locals = (await t.bulkGet(rows.map((r) => r.id))) as (Row | undefined)[]
        const puts: Row[] = []
        const dels: string[] = []
        rows.forEach((r, i) => {
          const local = locals[i]
          if (local && !(ms(r.updatedAt) > ms(local.updatedAt))) return // ties keep local
          if (!local && pendingIds.has(r.id)) return
          if (table === 'planWeeks' && r.deleted) dels.push(r.id)
          else if (r.deleted)
            puts.push({ ...(r.data as Row), deleted: true, updatedAt: r.updatedAt })
          else puts.push(r.data as Row)
        })
        if (puts.length) await t.bulkPut(puts)
        if (dels.length) await t.bulkDelete(dels)
        applied += puts.length + dels.length
      })
      cursor[table] = rows[rows.length - 1]!.serverUpdatedAt
      await setCursor({ ...cursor })
    }
    return applied
  }

  async function guarded(
    fn: () => Promise<{ pushed: number; pulled: number }>,
  ): Promise<SyncResult> {
    try {
      const r = await fn()
      await recordSuccess()
      return { ok: true, ...r }
    } catch (e) {
      await recordFailure(e)
      return { ok: false, error: errMsg(e) }
    }
  }

  const push = () => guarded(async () => ({ pushed: await pushInner(), pulled: 0 }))
  const pull = () => guarded(async () => ({ pushed: 0, pulled: await pullInner() }))

  /**
   * Pull, then push. Pulling first means a stale local edit is replaced by a newer remote one before it can
   * overwrite it on the server (push has no server-side conflict check).
   */
  const sync = () =>
    guarded(async () => {
      const pulled = await pullInner()
      const pushed = await pushInner()
      return { pushed, pulled }
    })

  async function applyFirstSyncChoice(choice: FirstSyncChoice): Promise<SyncResult> {
    await db.setSyncEnabled(true)
    if (choice === 'use-remote') {
      return guarded(async () => {
        await db.transaction(
          'rw',
          [...TABLE_NAMES.map((t) => db.table(t)), db.outbox, db.meta],
          async () => {
            suppressOutboxInCurrentTransaction(Dexie.currentTransaction)
            await Promise.all([...TABLE_NAMES.map((t) => db.table(t).clear()), db.outbox.clear()])
            await setCursor({})
          },
        )
        return { pushed: 0, pulled: await pullInner(true) }
      })
    }
    return guarded(async () => {
      // Replace remote: remote-only rows are tombstoned so they cannot merge back in later.
      for (const table of TABLE_NAMES) {
        const localIds = new Set((await db.table(table).toCollection().primaryKeys()).map(String))
        const stale = (await remote.pull(table, null))
          .filter((r) => !r.deleted && !localIds.has(r.id))
          .map((r) => ({ id: r.id, data: r.data, deleted: true, updatedAt: now() }))
        for (let i = 0; i < stale.length; i += PUSH_BATCH) {
          await remote.upsert(table, stale.slice(i, i + PUSH_BATCH))
        }
      }
      await db.enqueueAll()
      const pushed = await pushInner()
      return { pushed, pulled: await pullInner(true) }
    })
  }

  return {
    push,
    pull,
    sync,
    analyseFirstSync: () => analyseFirstSync(db, remote),
    applyFirstSyncChoice,
    pendingCount: () => db.outbox.count(),
    onOutboxChange: (cb: () => void) => db.onOutboxChange(cb),
    getLastSyncAt: async () => ((await db.meta.get('lastSyncAt'))?.value as string | null) ?? null,
    getLastSyncError: async () =>
      ((await db.meta.get('lastSyncError'))?.value as string | null) ?? null,
    isEnabled: () => db.isSyncEnabled(),
    setEnabled: (enabled: boolean) => db.setSyncEnabled(enabled),
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>

// ---------- auto sync ----------

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'offline' | 'error'
  pending: number
  lastSyncAt: string | null
  error: string | null
}

export interface AutoSyncOptions {
  debounceMs?: number
  isOnline?: () => boolean
  /** Where `online`/`offline` events are listened for. Defaults to window/globalThis. */
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
}

export function startAutoSync(
  engine: SyncEngine,
  {
    debounceMs = 2000,
    isOnline = () => globalThis.navigator?.onLine !== false,
    target = globalThis,
  }: AutoSyncOptions = {},
) {
  let status: SyncStatus = { state: 'idle', pending: 0, lastSyncAt: null, error: null }
  const listeners = new Set<(s: SyncStatus) => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let again = false
  let stopped = false

  const set = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch }
    listeners.forEach((l) => l(status))
  }
  const refresh = async () => {
    const [pending, lastSyncAt] = await Promise.all([engine.pendingCount(), engine.getLastSyncAt()])
    if (!stopped) set({ pending, lastSyncAt })
  }

  async function run() {
    if (stopped) return
    if (!isOnline()) {
      set({ state: 'offline' })
      await refresh()
      return
    }
    if (running) {
      again = true
      return
    }
    running = true
    set({ state: 'syncing' })
    try {
      const r = await engine.sync()
      await refresh()
      if (!stopped) set(r.ok ? { state: 'idle', error: null } : { state: 'error', error: r.error })
    } finally {
      running = false
    }
    if (again && !stopped) {
      again = false
      void run()
    }
  }

  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void run(), debounceMs)
  }
  const onOnline = () => void run()
  const onOffline = () => set({ state: 'offline' })

  target.addEventListener('online', onOnline)
  target.addEventListener('offline', onOffline)
  const unsubscribeOutbox = engine.onOutboxChange(() => {
    void refresh()
    schedule()
  })
  void refresh()
  void run()

  return Object.assign(
    () => {
      stopped = true
      clearTimeout(timer)
      target.removeEventListener('online', onOnline)
      target.removeEventListener('offline', onOffline)
      unsubscribeOutbox()
    },
    {
      getStatus: (): SyncStatus => status,
      subscribe: (cb: (s: SyncStatus) => void) => {
        listeners.add(cb)
        return () => void listeners.delete(cb)
      },
      syncNow: run,
    },
  )
}

export type AutoSync = ReturnType<typeof startAutoSync>
