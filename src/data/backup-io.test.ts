import { CatDB } from './db'
import { createRepo, type Repo } from './repo'
import { backupFilename, createBackupIO } from './backup-io'
import { seedTopics } from '../domain/syllabus-seed'

let dbs: CatDB[] = []
const mk = (): Repo => {
  const db = new CatDB(`test-${Math.random()}`)
  dbs.push(db)
  return createRepo(db)
}
const sess = (minutes = 45) => ({
  date: '2026-12-14',
  section: 'QA' as const,
  topicId: null,
  type: 'Practice' as const,
  minutes,
  attempted: 10,
  correct: 7,
  note: '',
})

beforeEach(() => localStorage.removeItem('cat.hasData'))
afterEach(async () => {
  for (const d of dbs) {
    d.close()
    await d.delete()
  }
  dbs = []
})

describe('backup-io', () => {
  it('names files by date', () => {
    expect(backupFilename('2026-12-14')).toBe('cat-backup-2026-12-14.json')
  })

  it('exports from one db and restores into an empty one', async () => {
    const a = mk()
    await a.addTopics(seedTopics())
    await a.logSession(sess())
    const json = await createBackupIO(a).exportJson('2026-12-14T10:00:00.000Z')
    expect(await a.getMeta('lastBackupAt')).toBe('2026-12-14T10:00:00.000Z')
    expect(localStorage.getItem('cat.hasData')).toBe('1')

    localStorage.removeItem('cat.hasData')
    const b = mk()
    const r = await createBackupIO(b).restoreFromJson(json)
    expect(r.ok).toBe(true)
    expect((await b.listTopics()).length).toBe((await a.listTopics()).length)
    expect(await b.listSessions()).toHaveLength(1)
    expect(await b.getMeta('lastBackupAt')).toBe('2026-12-14T10:00:00.000Z')
    expect(localStorage.getItem('cat.hasData')).toBe('1')
    if (r.ok) expect(r.counts.sessions).toBe(1)
  })

  it('rejects a newer-version file and leaves data untouched', async () => {
    const a = mk()
    await a.addTopics(seedTopics())
    await a.logSession(sess())
    const io = createBackupIO(a)
    const newer = JSON.stringify({
      ...JSON.parse(await io.exportJson()),
      schemaVersion: 2,
    })
    const topicsBefore = (await a.listTopics()).length
    const r = await io.restoreFromJson(newer)
    expect(r.ok).toBe(false)
    expect((await a.listTopics()).length).toBe(topicsBefore)
    expect(await a.listSessions()).toHaveLength(1)
  })

  it('replaces rather than merges existing data', async () => {
    const src = mk()
    await src.addTopics(seedTopics())
    const json = await createBackupIO(src).exportJson()

    const dst = mk()
    await dst.addTopics(seedTopics())
    await dst.logSession(sess(30))
    await dst.logSession(sess(20))
    expect(await dst.listSessions()).toHaveLength(2)

    expect((await createBackupIO(dst).restoreFromJson(json)).ok).toBe(true)
    expect(await dst.listSessions()).toHaveLength(0)
    expect((await dst.listTopics()).length).toBe((await src.listTopics()).length)
  })
})
