import { CatDB } from './db'
import { createRepo, RepoError, type Repo } from './repo'
import { seedTopics } from '../domain/syllabus-seed'
import type { Session } from '../domain/types'

let db: CatDB
let repo: Repo

beforeEach(async () => {
  db = new CatDB(`test-${Math.random()}`)
  repo = createRepo(db)
  await repo.addTopics(seedTopics())
})
afterEach(async () => {
  db.close()
  await db.delete()
})

const sess = (over: Partial<Session> = {}) => ({
  date: '2026-12-14',
  section: 'QA' as const,
  topicId: null,
  type: 'Practice' as const,
  minutes: 45,
  attempted: 10,
  correct: 7,
  note: '',
  ...over,
})

describe('logSession', () => {
  it('saves with id and timestamps', async () => {
    const s = await repo.logSession(sess())
    expect(s.id).toBeTruthy()
    expect(s.createdAt).toBe(s.updatedAt)
    expect(await repo.listSessions()).toHaveLength(1)
  })

  it('A12: rejects when a day would exceed 960 minutes', async () => {
    await repo.logSession(sess({ minutes: 600 }))
    await repo.logSession(sess({ minutes: 300 }))
    await expect(repo.logSession(sess({ minutes: 90 }))).rejects.toThrow(
      "That's over 16 hours for one day",
    )
    expect(await repo.listSessions()).toHaveLength(2)
  })

  it('allows exactly 960 and counts other days separately', async () => {
    await repo.logSession(sess({ minutes: 600 }))
    await repo.logSession(sess({ minutes: 360 }))
    await repo.logSession(sess({ date: '2026-12-15', minutes: 600 }))
    expect(await repo.listSessions()).toHaveLength(3)
  })

  it('updateSession bumps updatedAt and re-checks the daily cap, excluding itself', async () => {
    const a = await repo.logSession(sess({ minutes: 600 }))
    await repo.logSession(sess({ minutes: 300 }))
    await repo.updateSession(a.id, { minutes: 660 })
    await expect(repo.updateSession(a.id, { minutes: 700 })).rejects.toBeInstanceOf(RepoError)
    const row = (await repo.listSessions()).find((s) => s.id === a.id)!
    expect(row.minutes).toBe(660)
    expect(row.updatedAt >= a.updatedAt).toBe(true)
  })
})

describe('soft delete and undo (A14)', () => {
  it('hides deleted sessions and restores them on undo', async () => {
    const s = await repo.logSession(sess())
    await repo.softDelete('sessions', s.id)
    expect(await repo.listSessions()).toHaveLength(0)
    expect(await db.sessions.count()).toBe(1) // still stored for sync/backup
    await repo.restore('sessions', s.id)
    expect(await repo.listSessions()).toHaveLength(1)
  })

  it('deleted sessions free up the daily minutes', async () => {
    const s = await repo.logSession(sess({ minutes: 600 }))
    await repo.softDelete('sessions', s.id)
    await repo.logSession(sess({ minutes: 600 }))
    expect(await repo.listSessions()).toHaveLength(1)
  })
})

describe('topics', () => {
  it('setStage records forward and backward moves (A16)', async () => {
    const [t] = await repo.listTopics()
    await repo.setStage(t!.id, 2, '2026-12-14')
    await repo.setStage(t!.id, 1, '2026-12-15')
    const events = await repo.listStageEvents()
    expect(events.map((e) => [e.from, e.to]).sort()).toEqual([
      [0, 2],
      [2, 1],
    ])
    expect((await repo.listTopics())[0]!.stage).toBe(1)
  })

  it('setStage to the same stage writes nothing', async () => {
    const [t] = await repo.listTopics()
    await repo.setStage(t!.id, 0, '2026-12-14')
    expect(await repo.listStageEvents()).toHaveLength(0)
  })

  it('A17: custom topic with sessions cannot be deleted; unused one can', async () => {
    const used = await repo.addCustomTopic({
      section: 'QA',
      group: 'Extra',
      name: 'Used',
      estimateHours: 3,
    })
    const unused = await repo.addCustomTopic({
      section: 'QA',
      group: 'Extra',
      name: 'Unused',
      estimateHours: 3,
    })
    await repo.logSession(sess({ topicId: used.id }))
    await expect(repo.deleteTopic(used.id)).rejects.toThrow('only be hidden')
    await repo.deleteTopic(unused.id)
    expect((await repo.listTopics()).map((t) => t.name)).not.toContain('Unused')
  })

  it('built-in topics can only be hidden', async () => {
    const [t] = await repo.listTopics()
    await expect(repo.deleteTopic(t!.id)).rejects.toThrow('Built-in')
    await repo.updateTopic(t!.id, { hidden: true })
    expect((await repo.listTopics())[0]!.hidden).toBe(true)
  })

  it('custom topics are appended after the syllabus', async () => {
    const t = await repo.addCustomTopic({
      section: 'DILR',
      group: 'G',
      name: 'N',
      estimateHours: 2,
    })
    const all = await repo.listTopics()
    expect(all[all.length - 1]!.id).toBe(t.id)
  })
})

describe('settings and meta', () => {
  it('saveSettings keeps createdAt and bumps updatedAt', async () => {
    const base = {
      examDate: '2027-11-28',
      planStart: '2026-12-14',
      weekdayMinutes: 120,
      saturdayMinutes: 240,
      sundayMinutes: 240,
      weekdaySlot: '19:00',
      weekendSlot: '10:00',
      phases: [],
      streak: { weekdayMinutes: 60, weekendMinutes: 180 },
    }
    const a = await repo.saveSettings(base)
    const b = await repo.saveSettings({ ...base, weekdayMinutes: 90 })
    expect(b.createdAt).toBe(a.createdAt)
    expect((await repo.getSettings())!.weekdayMinutes).toBe(90)
  })

  it('meta round trips', async () => {
    await repo.setMeta('lastReflowWeek', '2026-12-14')
    expect(await repo.getMeta('lastReflowWeek')).toBe('2026-12-14')
    expect(await repo.getMeta('missing')).toBeUndefined()
  })
})

describe('replaceAll', () => {
  it('replaces every table', async () => {
    await repo.logSession(sess())
    const snapshot = await repo.readAll()
    await repo.logSession(sess({ date: '2026-12-15' }))
    await repo.replaceAll(snapshot)
    expect(await repo.listSessions()).toHaveLength(1)
  })

  it('is atomic: a failure mid-way leaves the old data untouched', async () => {
    await repo.logSession(sess())
    const bad = await repo.readAll()
    // a topic row without the primary key makes bulkPut throw after the clears
    bad.topics = [{} as never]
    await expect(repo.replaceAll(bad)).rejects.toThrow()
    expect(await repo.listSessions()).toHaveLength(1)
    expect((await repo.listTopics()).length).toBeGreaterThan(0)
  })
})
