import { Cloud, CloudAlert, CloudOff, RefreshCw } from 'lucide-react'
import type { SyncStatus as Status } from '../../sync/sync'

export function describeSync(s: Status, now: number = Date.now()): string {
  if (s.state === 'syncing') return 'Syncing…'
  if (s.state === 'offline') return 'Offline, will sync when back'
  if (s.state === 'error') return s.error ? `Could not sync: ${s.error}` : 'Could not sync'
  if (s.pending > 0) return `${s.pending} ${s.pending === 1 ? 'change' : 'changes'} waiting`
  if (!s.lastSyncAt) return 'Not synced yet'
  const mins = Math.floor((now - Date.parse(s.lastSyncAt)) / 60000)
  if (mins < 1) return 'Synced just now'
  if (mins < 60) return `Synced ${mins} min ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `Synced ${hrs} h ago`
  return `Synced ${Math.floor(hrs / 24)} d ago`
}

function shortText(s: Status): string {
  if (s.state === 'syncing') return 'Syncing'
  if (s.state === 'offline') return 'Offline'
  if (s.state === 'error') return 'Not synced'
  if (s.pending > 0) return `${s.pending} waiting`
  return 'Synced'
}

/** Small pill: cloud icon plus one or two words. The full sentence is in the title/aria-label. */
export function SyncStatusPill({ status, className = '' }: { status: Status; className?: string }) {
  const bad = status.state === 'error'
  const Icon = bad
    ? CloudAlert
    : status.state === 'offline'
      ? CloudOff
      : status.state === 'syncing'
        ? RefreshCw
        : Cloud
  return (
    <span
      title={describeSync(status)}
      aria-label={describeSync(status)}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        bad ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-600'
      } ${className}`}
    >
      <Icon size={14} aria-hidden className={status.state === 'syncing' ? 'animate-spin' : ''} />
      {shortText(status)}
    </span>
  )
}
