/**
 * Remote side of sync (plan T29). The engine only talks to the RemoteStore interface, so tests use an
 * in-memory fake. The Supabase implementation maps to the schema in supabase/migrations/0001_init.sql.
 * Only a client created by the caller (anon key + user session) is ever used; no service role key here.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { TableName } from '../data/db'

export interface RemoteRow {
  id: string
  data: unknown
  updatedAt: string
  deleted: boolean
}

export interface RemotePulledRow extends RemoteRow {
  serverUpdatedAt: string
}

export interface RemoteStore {
  upsert(table: TableName, rows: RemoteRow[]): Promise<void>
  /** Rows with server_updated_at > since (all rows when null), ascending by serverUpdatedAt. */
  pull(table: TableName, since: string | null): Promise<RemotePulledRow[]>
}

export const REMOTE_TABLE: Record<TableName, string> = {
  settings: 'settings',
  topics: 'topics',
  stageEvents: 'stage_events',
  sessions: 'sessions',
  mocks: 'mocks',
  deadlines: 'deadlines',
  planWeeks: 'plan_weeks',
}

const PAGE = 500

export function createSupabaseRemote(client: SupabaseClient): RemoteStore {
  const idCol = (t: TableName) => (t === 'planWeeks' ? 'week_start' : 'id')

  return {
    async upsert(table, rows) {
      if (rows.length === 0) return
      const col = idCol(table)
      const payload = rows.map((r) => ({
        [col]: r.id,
        data: r.data,
        updated_at: r.updatedAt,
        deleted: r.deleted,
      }))
      const { error } = await client
        .from(REMOTE_TABLE[table])
        .upsert(payload, { onConflict: `owner_id,${col}` })
      if (error) throw new Error(error.message)
    },

    async pull(table, since) {
      const col = idCol(table)
      const out: RemotePulledRow[] = []
      for (let from = 0; ; from += PAGE) {
        let q = client
          .from(REMOTE_TABLE[table])
          .select(`${col}, data, updated_at, deleted, server_updated_at`)
        if (since) q = q.gt('server_updated_at', since)
        const { data, error } = await q
          .order('server_updated_at', { ascending: true })
          .order(col, { ascending: true })
          .range(from, from + PAGE - 1)
        if (error) throw new Error(error.message)
        const page = (data ?? []) as unknown as Record<string, unknown>[]
        for (const r of page) {
          out.push({
            id: String(r[col]),
            data: r.data,
            updatedAt: String(r.updated_at),
            deleted: r.deleted === true,
            serverUpdatedAt: String(r.server_updated_at),
          })
        }
        if (page.length < PAGE) break
      }
      return out
    },
  }
}
