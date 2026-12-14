import type { BaseRecord, Id, IsoTime } from './types'

export function newId(): Id {
  return crypto.randomUUID()
}

export function nowIso(): IsoTime {
  return new Date().toISOString()
}

/** Fresh BaseRecord fields for a new record. */
export function baseRecord(id: Id = newId(), at: IsoTime = nowIso()): BaseRecord {
  return { id, createdAt: at, updatedAt: at, deleted: false }
}
