import { db as defaultDb, TABLE_NAMES, type CatDB, type TableName } from './db'
import type { Table } from 'dexie'
import { baseRecord, newId, nowIso } from '../domain/ids'
import { MAX_DAY_MINUTES } from '../domain/validation'
import type {
  Deadline,
  Id,
  LocalDate,
  Mock,
  PlanWeek,
  Section,
  Session,
  Settings,
  Stage,
  StageEvent,
  Topic,
} from '../domain/types'

export const SETTINGS_ID = 'settings'

export class RepoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RepoError'
  }
}

type Stamped = { updatedAt: string; deleted: boolean }
const live = <T extends Stamped>(rows: T[]): T[] => rows.filter((r) => !r.deleted)

export function createRepo(db: CatDB = defaultDb) {
  /** Read-write transaction that also covers the outbox, so queued changes commit with the write. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tx = <T>(tables: Table<any, any>[], fn: () => Promise<T>) =>
    db.transaction('rw', [...tables, db.outbox], fn)

  // ---------- settings ----------
  async function getSettings(): Promise<Settings | undefined> {
    const s = await db.settings.get(SETTINGS_ID)
    return s && !s.deleted ? s : undefined
  }

  async function saveSettings(s: Omit<Settings, 'id' | 'createdAt' | 'updatedAt' | 'deleted'>) {
    const existing = await db.settings.get(SETTINGS_ID)
    const rec: Settings = existing
      ? { ...existing, ...s, updatedAt: nowIso(), deleted: false }
      : { ...baseRecord(SETTINGS_ID), ...s }
    await tx([db.settings], () => db.settings.put(rec))
    return rec
  }

  // ---------- topics ----------
  const listTopics = async (): Promise<Topic[]> =>
    live(await db.topics.toArray()).sort((a, b) => a.order - b.order)

  async function addTopics(topics: Topic[]) {
    await tx([db.topics], () => db.topics.bulkPut(topics))
  }

  async function addCustomTopic(input: {
    section: Section
    group: string
    name: string
    estimateHours: number
  }): Promise<Topic> {
    const all = await db.topics.toArray()
    const maxOrder = all.reduce((m, t) => Math.max(m, t.order), 0)
    const topic: Topic = {
      ...baseRecord(),
      ...input,
      stage: 0,
      hidden: false,
      custom: true,
      packed: true,
      order: maxOrder + 10,
    }
    await tx([db.topics], () => db.topics.add(topic))
    return topic
  }

  async function updateTopic(
    id: Id,
    patch: Partial<Pick<Topic, 'name' | 'group' | 'estimateHours' | 'hidden'>>,
  ) {
    const t = await db.topics.get(id)
    if (!t || t.deleted) throw new RepoError('Topic not found')
    await tx([db.topics], () => db.topics.put({ ...t, ...patch, updatedAt: nowIso() }))
  }

  /** Records a StageEvent for every change (forward or backward). */
  async function setStage(topicId: Id, to: Stage, today: LocalDate): Promise<void> {
    await tx([db.topics, db.stageEvents], async () => {
      const t = await db.topics.get(topicId)
      if (!t || t.deleted) throw new RepoError('Topic not found')
      if (t.stage === to) return
      const at = nowIso()
      await db.topics.put({ ...t, stage: to, updatedAt: at })
      const ev: StageEvent = {
        ...baseRecord(newId(), at),
        topicId,
        from: t.stage,
        to,
        at,
        date: today,
      }
      await db.stageEvents.add(ev)
    })
  }

  /** Only custom topics with no sessions may be deleted; everything else must be hidden (A17). */
  async function deleteTopic(id: Id): Promise<void> {
    await tx([db.topics, db.sessions], async () => {
      const t = await db.topics.get(id)
      if (!t || t.deleted) throw new RepoError('Topic not found')
      if (!t.custom) throw new RepoError('Built-in topics can only be hidden')
      const used = live(await db.sessions.where('topicId').equals(id).toArray())
      if (used.length > 0) throw new RepoError('This topic has sessions, so it can only be hidden')
      await db.topics.put({ ...t, deleted: true, updatedAt: nowIso() })
    })
  }

  // ---------- sessions ----------
  const listSessions = async (): Promise<Session[]> =>
    live(await db.sessions.toArray()).sort((a, b) => a.date.localeCompare(b.date))

  async function minutesOnDay(date: LocalDate, excludeId?: Id): Promise<number> {
    const rows = live(await db.sessions.where('date').equals(date).toArray())
    return rows.filter((r) => r.id !== excludeId).reduce((n, r) => n + r.minutes, 0)
  }

  async function logSession(input: Omit<Session, keyof ReturnType<typeof baseRecord>>) {
    return tx([db.sessions], async () => {
      if ((await minutesOnDay(input.date)) + input.minutes > MAX_DAY_MINUTES) {
        throw new RepoError("That's over 16 hours for one day")
      }
      const s: Session = { ...baseRecord(), ...input }
      await db.sessions.add(s)
      return s
    })
  }

  async function updateSession(
    id: Id,
    patch: Partial<Omit<Session, keyof ReturnType<typeof baseRecord>>>,
  ) {
    await tx([db.sessions], async () => {
      const s = await db.sessions.get(id)
      if (!s || s.deleted) throw new RepoError('Session not found')
      const next = { ...s, ...patch, updatedAt: nowIso() }
      if ((await minutesOnDay(next.date, id)) + next.minutes > MAX_DAY_MINUTES) {
        throw new RepoError("That's over 16 hours for one day")
      }
      await db.sessions.put(next)
    })
  }

  // ---------- generic soft delete / undo ----------
  async function softDelete(table: Exclude<TableName, 'planWeeks' | 'settings'>, id: Id) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = db[table] as any
    const row = await t.get(id)
    if (!row) throw new RepoError('Record not found')
    await tx([t], () => t.put({ ...row, deleted: true, updatedAt: nowIso() }))
  }

  async function restore(table: Exclude<TableName, 'planWeeks' | 'settings'>, id: Id) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = db[table] as any
    const row = await t.get(id)
    if (!row) throw new RepoError('Record not found')
    await tx([t], () => t.put({ ...row, deleted: false, updatedAt: nowIso() }))
  }

  // ---------- mocks & deadlines ----------
  const listMocks = async (): Promise<Mock[]> =>
    live(await db.mocks.toArray()).sort((a, b) => a.date.localeCompare(b.date))
  const saveMock = async (m: Mock) =>
    void (await tx([db.mocks], () => db.mocks.put({ ...m, updatedAt: nowIso() })))

  const listDeadlines = async (): Promise<Deadline[]> =>
    live(await db.deadlines.toArray()).sort((a, b) => a.date.localeCompare(b.date))
  const saveDeadline = async (d: Deadline) =>
    void (await tx([db.deadlines], () => db.deadlines.put({ ...d, updatedAt: nowIso() })))

  const listStageEvents = async (): Promise<StageEvent[]> => live(await db.stageEvents.toArray())

  // ---------- plan weeks & meta ----------
  const listPlanWeeks = (): Promise<PlanWeek[]> => db.planWeeks.orderBy('weekStart').toArray()
  async function replacePlanWeeks(fromWeek: LocalDate, weeks: PlanWeek[]) {
    await tx([db.planWeeks], async () => {
      await db.planWeeks.where('weekStart').aboveOrEqual(fromWeek).delete()
      await db.planWeeks.bulkPut(weeks)
    })
  }
  const getMeta = async <T>(key: string): Promise<T | undefined> =>
    (await db.meta.get(key))?.value as T | undefined
  const setMeta = async (key: string, value: unknown) => void (await db.meta.put({ key, value }))

  // ---------- bulk ----------
  /** Everything in one structure, soft-deleted rows included (for backup). */
  async function readAll() {
    return {
      settings: await db.settings.toArray(),
      topics: await db.topics.toArray(),
      stageEvents: await db.stageEvents.toArray(),
      sessions: await db.sessions.toArray(),
      mocks: await db.mocks.toArray(),
      deadlines: await db.deadlines.toArray(),
      planWeeks: await db.planWeeks.toArray(),
    }
  }

  /** Atomic: if anything throws, the old data is untouched. */
  async function replaceAll(data: Awaited<ReturnType<typeof readAll>>) {
    await db.transaction(
      'rw',
      [
        db.settings,
        db.topics,
        db.stageEvents,
        db.sessions,
        db.mocks,
        db.deadlines,
        db.planWeeks,
        db.outbox,
      ],
      async () => {
        // Queue what exists now (so rows the restore drops are noticed) before the clear.
        if (db.isSyncEnabled()) {
          for (const name of TABLE_NAMES) {
            const keys = await db.table(name).toCollection().primaryKeys()
            await db.outbox.bulkAdd(keys.map((k) => ({ table: name, id: String(k) })))
          }
        }
        await Promise.all(
          [
            db.settings,
            db.topics,
            db.stageEvents,
            db.sessions,
            db.mocks,
            db.deadlines,
            db.planWeeks,
          ].map((t) => t.clear()),
        )
        await db.settings.bulkPut(data.settings)
        await db.topics.bulkPut(data.topics)
        await db.stageEvents.bulkPut(data.stageEvents)
        await db.sessions.bulkPut(data.sessions)
        await db.mocks.bulkPut(data.mocks)
        await db.deadlines.bulkPut(data.deadlines)
        await db.planWeeks.bulkPut(data.planWeeks)
      },
    )
  }

  return {
    getSettings,
    saveSettings,
    listTopics,
    addTopics,
    addCustomTopic,
    updateTopic,
    setStage,
    deleteTopic,
    listSessions,
    logSession,
    updateSession,
    softDelete,
    restore,
    listMocks,
    saveMock,
    listDeadlines,
    saveDeadline,
    listStageEvents,
    listPlanWeeks,
    replacePlanWeeks,
    getMeta,
    setMeta,
    readAll,
    replaceAll,
  }
}

export type Repo = ReturnType<typeof createRepo>
export const repo = createRepo()
