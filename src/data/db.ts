import Dexie, { type Table } from 'dexie'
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

/**
 * Dexie v1 schema (plan T5). Future versions must be additive only
 * (new stores/indexes, never removed fields) so an older build can still read the data.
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
  }
}

export const db = new CatDB()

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

/** Ask the browser not to evict our storage. Safe to call repeatedly; ignored if unsupported. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
