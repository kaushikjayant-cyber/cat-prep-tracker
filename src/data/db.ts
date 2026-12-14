import Dexie, { type Table, type Transaction } from 'dexie'
import type {
  Deadline,
  Mock,
  PlanWeek,
  MetaEntry,
  Session,
  Settings,
  StageEvent,
  Topic,
} from '../domain/types'

export const TABLE_NAMES = [
  'settings',
  'topics',
  'stageEvents',
  'sessions',
  'mocks',
  'deadlines',
  'planWeeks',
] as const
export type TableName = (typeof TABLE_NAMES)[number]

/** Pending local change waiting to be pushed to the account (Phase 2 sync, plan T29). */
export interface OutboxEntry {
  seq?: number
  table: TableName
  id: string
}

/** Marker the sync engine sets on its own transactions so applied remote rows are not re-queued. */
type SyncTransaction = Transaction & { suppressOutbox?: boolean }

/** Run inside a transaction: writes made in it do not enter the outbox (used for pulls). */
export function suppressOutboxInCurrentTransaction(trans: Transaction | null): void {
  if (trans) (trans as SyncTransaction).suppressOutbox = true
}

/**
 * Dexie schema (plan T5, T29). v1 is Phase 1; v2 adds `outbox`. Future versions must be additive only
 * (new stores/indexes, never removed fields) so an older build can still read the data.
 *
 * Outbox capture lives here (table hooks) so every repo write is queued in the same transaction as the
 * write itself, whenever sync is enabled. src/sync reads the outbox; src/data never imports src/sync.
 */
export class CatDB extends Dexie {
  settings!: Table<Settings, string>
  topics!: Table<Topic, string>
  stageEvents!: Table<StageEvent, string>
  sessions!: Table<Session, string>
  mocks!: Table<Mock, string>
  deadlines!: Table<Deadline, string>
  planWeeks!: Table<PlanWeek, string>
  meta!: Table<MetaEntry, string>
  outbox!: Table<OutboxEntry, number>

  /** Cached copy of meta 'syncEnabled' (hooks are synchronous). Loaded on open. */
  private syncOn = false
  private outboxListeners = new Set<() => void>()

  constructor(name = 'cat-tracker') {
    super(name)
    this.version(1).stores({
      settings: 'id',
      topics: 'id, section, hidden',
      stageEvents: 'id, topicId, date',
      sessions: 'id, date, topicId',
      mocks: 'id, date',
      deadlines: 'id, date',
      planWeeks: 'weekStart',
      meta: 'key',
    })
    this.version(2).stores({ outbox: '++seq, table, id' })

    this.on('ready', async () => {
      this.syncOn = ((await this.meta.get('syncEnabled'))?.value ?? false) === true
    })

    for (const name of TABLE_NAMES) {
      const enqueue = (id: unknown, trans: Transaction) => {
        if (!this.syncOn || (trans as SyncTransaction).suppressOutbox) return
        this.queue(trans, { table: name, id: String(id) })
      }
      this.table(name).hook('creating', function (primKey, _obj, trans) {
        enqueue(primKey, trans)
      })
      this.table(name).hook('updating', function (_mods, primKey, _obj, trans) {
        enqueue(primKey, trans)
      })
      this.table(name).hook('deleting', function (primKey, _obj, trans) {
        enqueue(primKey, trans)
      })
    }
  }

  private queue(trans: Transaction, entry: OutboxEntry) {
    if (trans.storeNames.includes('outbox')) {
      // Same transaction as the write: it commits or rolls back with it.
      void trans.table('outbox').add(entry)
    } else {
      // Write made outside a repo transaction (implicit single-table tx): queue right after commit.
      trans.on('complete', () => {
        void this.outbox.add(entry).catch(() => undefined)
      })
    }
    this.notifyOutbox(trans)
  }

  private notifyOutbox(trans: Transaction) {
    trans.on('complete', () => this.outboxListeners.forEach((cb) => cb()))
  }

  /** Called (after commit) whenever local writes were queued. Returns an unsubscribe function. */
  onOutboxChange(cb: () => void): () => void {
    this.outboxListeners.add(cb)
    return () => void this.outboxListeners.delete(cb)
  }

  isSyncEnabled(): boolean {
    return this.syncOn
  }

  /** Turns outbox capture on or off. Turning it off drops the pending queue (back to local-only). */
  async setSyncEnabled(enabled: boolean): Promise<void> {
    await this.transaction('rw', this.meta, this.outbox, async () => {
      await this.meta.put({ key: 'syncEnabled', value: enabled })
      if (!enabled) await this.outbox.clear()
    })
    this.syncOn = enabled
  }

  /** Queue a row for push regardless of hooks (used by restore-from-backup and first-sync upload). */
  async enqueueAll(): Promise<void> {
    await this.transaction(
      'rw',
      [...TABLE_NAMES.map((n) => this.table(n)), this.outbox],
      async () => {
        for (const name of TABLE_NAMES) {
          const keys = await this.table(name).toCollection().primaryKeys()
          await this.outbox.bulkAdd(keys.map((k) => ({ table: name, id: String(k) })))
        }
      },
    )
  }
}

export const db = new CatDB()

/** Ask the browser not to evict our storage. Safe to call repeatedly; ignored if unsupported. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
