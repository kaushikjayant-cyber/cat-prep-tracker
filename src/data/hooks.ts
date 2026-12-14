import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { repo } from './repo'
import { META } from './plan-store'
import { deriveState, type DerivedState, type RawState } from './derive'
import { toLocalDate } from '../domain/dates'
import type { LocalDate } from '../domain/types'
import type { PhaseOverflow } from '../domain/plan'

/** Today's local date; refreshes after midnight and when the tab regains focus. */
export function useToday(): LocalDate {
  const [today, setToday] = useState(() => toLocalDate())
  useEffect(() => {
    const tick = () => setToday(toLocalDate())
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return today
}

/** `undefined` while loading, `null` when the app has not been set up, else the settings. */
export const useSettings = () => useLiveQuery(async () => (await repo.getSettings()) ?? null, [])
export const useTopics = () => useLiveQuery(() => repo.listTopics(), [])
export const useSessions = () => useLiveQuery(() => repo.listSessions(), [])
export const useMocks = () => useLiveQuery(() => repo.listMocks(), [])
export const useDeadlines = () => useLiveQuery(() => repo.listDeadlines(), [])
export const usePlanWeeks = () => useLiveQuery(() => repo.listPlanWeeks(), [])
export const useMeta = <T>(key: string) =>
  useLiveQuery(async () => ((await db.meta.get(key))?.value as T | undefined) ?? null, [key])

/**
 * Everything the screens need, recomputed whenever any stored row changes.
 * `undefined` while loading, `null` when the app is not set up yet.
 */
export function useAppState(): DerivedState | null | undefined {
  const today = useToday()
  const settings = useSettings()
  const topics = useTopics()
  const sessions = useSessions()
  const stageEvents = useLiveQuery(() => repo.listStageEvents(), [])
  const mocks = useMocks()
  const deadlines = useDeadlines()
  const planWeeks = usePlanWeeks()
  const overflow = useMeta<PhaseOverflow[]>(META.overflow)
  const reflowText = useMeta<string>(META.reflowText)
  const lastBackupAt = useMeta<string>(META.lastBackupAt)

  return useMemo(() => {
    if (settings === null) return null
    if (
      !settings ||
      !topics ||
      !sessions ||
      !stageEvents ||
      !mocks ||
      !deadlines ||
      !planWeeks ||
      overflow === undefined ||
      reflowText === undefined ||
      lastBackupAt === undefined
    ) {
      return undefined
    }
    const raw: RawState = {
      settings,
      topics,
      sessions,
      stageEvents,
      mocks,
      deadlines,
      planWeeks,
      overflow: overflow ?? [],
      reflowText,
      lastBackupAt,
      today,
    }
    return deriveState(raw)
  }, [
    settings,
    topics,
    sessions,
    stageEvents,
    mocks,
    deadlines,
    planWeeks,
    overflow,
    reflowText,
    lastBackupAt,
    today,
  ])
}
