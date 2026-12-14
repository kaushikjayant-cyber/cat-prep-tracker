/** Backup export/restore against the repo (spec B13, plan T13). */
import type { Repo } from './repo'
import { buildBackup, parseBackup } from '../domain/backup'
import type { IsoTime, LocalDate } from '../domain/types'

export const backupFilename = (date: LocalDate) => `cat-backup-${date}.json`

const HAS_DATA_KEY = 'cat.hasData'

function markHasData() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HAS_DATA_KEY, '1')
  } catch {
    // storage unavailable (private mode etc.): the flag is only a hint
  }
}

export function createBackupIO(repo: Repo) {
  async function exportJson(now: IsoTime = new Date().toISOString()): Promise<string> {
    const file = buildBackup(await repo.readAll(), now)
    const json = JSON.stringify(file, null, 2)
    await repo.setMeta('lastBackupAt', now)
    markHasData()
    return json
  }

  async function restoreFromJson(
    json: string,
  ): Promise<{ ok: true; counts: Record<string, number> } | { ok: false; reason: string }> {
    const parsed = parseBackup(json)
    if (!parsed.ok) return parsed
    await repo.replaceAll(parsed.data)
    markHasData()
    await repo.setMeta('lastBackupAt', parsed.exportedAt)
    return { ok: true, counts: parsed.counts }
  }

  return { exportJson, restoreFromJson }
}
