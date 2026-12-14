/**
 * Talks to Supabase for the opt-in leaderboard. Nothing here runs unless the user joined.
 * Opt-in state lives in the Dexie meta table (no schema change): 'leaderboardJoined', 'leaderboardName'.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { repo } from '../data/repo'
import type { LeaderboardEntry, LeaderboardRow } from '../domain/leaderboard'

export const META_JOINED = 'leaderboardJoined'
export const META_NAME = 'leaderboardName'

export const NAME_TAKEN = 'That name is taken, try another'

export type JoinResult = { ok: true } | { ok: false; error: string }
export interface PublishResult {
  ok: boolean
  /** 'not-on-board' means the row is gone (removed or another account); otherwise a short note. */
  reason?: string
}
export type BoardResult = { ok: true; rows: LeaderboardRow[] } | { ok: false; error: string }

interface MetaStore {
  getMeta<T>(key: string): Promise<T | undefined>
  setMeta(key: string, value: unknown): Promise<void>
}

/** The columns written for an entry. owner_id is added by the caller on insert only. */
function scoreColumns(e: LeaderboardEntry) {
  return {
    week_start: e.weekStart,
    week_score: e.weekScore,
    overall_score: e.overallScore,
    weeks_counted: e.weeksCounted,
    mocks_taken: e.mocksTaken,
    best_mock_score: e.bestMockScore,
    latest_mock_score: e.latestMockScore,
    best_mock_percentile: e.bestMockPercentile,
  }
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

export function createLeaderboardService(
  client: SupabaseClient,
  userId: string,
  store: MetaStore = repo,
) {
  return {
    async getLocal(): Promise<{ joined: boolean; name: string }> {
      return {
        joined: (await store.getMeta<boolean>(META_JOINED)) === true,
        name: (await store.getMeta<string>(META_NAME)) ?? '',
      }
    },

    /** Joins (or re-joins) the board with this name and first scores. */
    async join(name: string, entry: LeaderboardEntry): Promise<JoinResult> {
      const display = name.trim()
      try {
        const { error } = await client
          .from('leaderboard')
          .upsert(
            { owner_id: userId, display_name: display, ...scoreColumns(entry) },
            { onConflict: 'owner_id' },
          )
        if (error) {
          if (error.code === '23505') return { ok: false, error: NAME_TAKEN }
          if (error.code === '23514') return { ok: false, error: 'That name is not allowed' }
          return { ok: false, error: 'Could not join right now. Try again in a moment.' }
        }
        await store.setMeta(META_NAME, display)
        await store.setMeta(META_JOINED, true)
        return { ok: true }
      } catch (e) {
        return { ok: false, error: messageOf(e) }
      }
    },

    /** Updates your own row's scores. Never throws. */
    async publish(entry: LeaderboardEntry): Promise<PublishResult> {
      try {
        const { data, error } = await client
          .from('leaderboard')
          .update(scoreColumns(entry))
          .eq('owner_id', userId)
          .select('owner_id')
        if (error) return { ok: false, reason: error.message }
        if (!data || data.length === 0) return { ok: false, reason: 'not-on-board' }
        return { ok: true }
      } catch (e) {
        return { ok: false, reason: messageOf(e) }
      }
    },

    /** Deletes your row and forgets the opt-in on this device. */
    async leave(): Promise<JoinResult> {
      try {
        const { error } = await client.from('leaderboard').delete().eq('owner_id', userId)
        if (error) return { ok: false, error: 'Could not leave right now. Try again in a moment.' }
        await store.setMeta(META_JOINED, false)
        await store.setMeta(META_NAME, '')
        return { ok: true }
      } catch (e) {
        return { ok: false, error: messageOf(e) }
      }
    },

    /** Marks this device as not joined without touching the server (the row is already gone). */
    async forgetLocal(): Promise<void> {
      await store.setMeta(META_JOINED, false)
    },

    async fetchBoard(): Promise<BoardResult> {
      try {
        const { data, error } = await client
          .from('leaderboard_public')
          .select('*')
          .order('overall_score', { ascending: false })
          .limit(1000)
        if (error) return { ok: false, error: 'Could not load the leaderboard. Try again.' }
        return { ok: true, rows: (data ?? []) as LeaderboardRow[] }
      } catch (e) {
        return { ok: false, error: messageOf(e) }
      }
    },
  }
}

export type LeaderboardService = ReturnType<typeof createLeaderboardService>
