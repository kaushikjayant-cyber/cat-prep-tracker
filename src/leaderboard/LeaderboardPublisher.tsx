import { useMeta } from '../data/hooks'
import { useSync } from '../sync/SyncProvider'
import { META_JOINED } from './service'
import { useAutoPublish } from './useLeaderboard'

function Publisher() {
  useAutoPublish()
  return null
}

/**
 * Mounted once in App. Renders nothing, and does no scoring work unless this device joined the
 * leaderboard and is signed in, so people who never opt in see no change.
 */
export function LeaderboardPublisher() {
  const { userId } = useSync()
  const joined = useMeta<boolean>(META_JOINED) === true
  return userId && joined ? <Publisher /> : null
}
