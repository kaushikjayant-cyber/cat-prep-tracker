import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppState, useMeta, useMocks } from '../data/hooks'
import {
  buildEntry,
  validateDisplayName,
  type LeaderboardEntry,
  type LeaderboardRow,
} from '../domain/leaderboard'
import { useSync } from '../sync/SyncProvider'
import {
  META_JOINED,
  META_NAME,
  createLeaderboardService,
  type JoinResult,
  type LeaderboardService,
} from './service'

export type LeaderboardState = 'not-configured' | 'signed-out' | 'not-joined' | 'joined'

export const PUBLISH_DEBOUNCE_MS = 3000

/** The entry for the current scores, or null while data is still loading. */
export function useMyEntry(): LeaderboardEntry | null {
  const app = useAppState()
  const mocks = useMocks()
  return useMemo(() => {
    if (!app || !mocks) return null
    return buildEntry({
      today: app.today,
      history: app.history,
      thisWeekScore: app.thisWeek.score,
      mocks,
      weekStart: app.weekStart,
    })
  }, [app, mocks])
}

function useService(): LeaderboardService | null {
  const { client, userId } = useSync()
  return useMemo(
    () => (client && userId ? createLeaderboardService(client, userId) : null),
    [client, userId],
  )
}

export function useLeaderboard() {
  const sync = useSync()
  const service = useService()
  const joinedMeta = useMeta<boolean>(META_JOINED)
  const nameMeta = useMeta<string>(META_NAME)
  const entry = useMyEntry()

  const state: LeaderboardState = !sync.configured
    ? 'not-configured'
    : sync.userId === null
      ? 'signed-out'
      : joinedMeta === true
        ? 'joined'
        : 'not-joined'
  /** True until the stored session and the local opt-in flag have been read. */
  const checking = sync.configured && (!sync.ready || joinedMeta === undefined)

  const [rows, setRows] = useState<LeaderboardRow[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null)

  const apply = useCallback((r: Awaited<ReturnType<LeaderboardService['fetchBoard']>>) => {
    if (r.ok) {
      setRows(r.rows)
      setFetchedAt(new Date())
    } else {
      setError(r.error)
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!service) return
    setRefreshing(true)
    setError(null)
    apply(await service.fetchBoard())
    setRefreshing(false)
  }, [service, apply])

  // Load the board when the screen opens (state is only set after the response arrives).
  useEffect(() => {
    if (state !== 'joined' || !service) return
    let cancelled = false
    void service.fetchBoard().then((r) => {
      if (!cancelled) apply(r)
    })
    return () => {
      cancelled = true
    }
  }, [state, service, apply])

  const loading = refreshing || (state === 'joined' && fetchedAt === null && error === null)

  const join = useCallback(
    async (name: string): Promise<JoinResult> => {
      if (!service) return { ok: false, error: 'Sign in on Account to join' }
      const problem = validateDisplayName(name)
      if (problem) return { ok: false, error: problem }
      if (!entry) return { ok: false, error: 'Your scores are still loading. Try again.' }
      return service.join(name, entry)
    },
    [service, entry],
  )

  const leave = useCallback(async (): Promise<JoinResult> => {
    if (!service) return { ok: false, error: 'Sign in on Account to leave' }
    const r = await service.leave()
    if (r.ok) setRows([])
    return r
  }, [service])

  return {
    state,
    checking,
    name: nameMeta ?? '',
    rows,
    loading,
    error,
    fetchedAt,
    join,
    leave,
    refresh,
  }
}

/**
 * While joined and signed in: publish the current entry on app open and whenever it changes,
 * after a short pause. Failures are silent; the next change retries. If our row no longer
 * exists on the server (removed, or a different account on this device) the opt-in is cleared.
 */
export function useAutoPublish(): void {
  const service = useService()
  const joined = useMeta<boolean>(META_JOINED) === true
  const entry = useMyEntry()
  const last = useRef<string | null>(null)
  const key = entry ? JSON.stringify(entry) : null

  useEffect(() => {
    if (!service || !joined || !entry || key === null || key === last.current) return
    const timer = setTimeout(() => {
      void service.publish(entry).then((r) => {
        if (r.ok) last.current = key
        else if (r.reason === 'not-on-board') void service.forgetLocal()
      })
    }, PUBLISH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [service, joined, entry, key])
}
