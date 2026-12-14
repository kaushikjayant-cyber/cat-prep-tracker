import { CatDB } from './db'
import { createRepo, type Repo } from './repo'
import { createPlanStore, META } from './plan-store'
import { defaultSettingsInput } from '../domain/validation'

let db: CatDB
let repo: Repo
beforeEach(() => {
  db = new CatDB(`test-${Math.random()}`)
  repo = createRepo(db)
})
afterEach(async () => {
  db.close()
  await db.delete()
})

const TODAY = '2026-12-14'
const input = () => defaultSettingsInput(TODAY)

describe('initialise (A1)', () => {
  it('seeds syllabus, plan weeks, and phase + exam deadlines', async () => {
    const store = createPlanStore(repo)
    const s = await store.initialise(input(), TODAY)
    expect(s.planStart).toBe('2026-12-14')
    expect((await repo.listTopics()).length).toBe(49)
    const weeks = await repo.listPlanWeeks()
    expect(weeks[0]!.weekStart).toBe('2026-12-14')
    expect(weeks).toHaveLength(50)
    const deadlines = await repo.listDeadlines()
    expect(deadlines.map((d) => d.kind).sort()).toEqual(['exam', 'phase', 'phase', 'phase'])
    expect(await repo.getMeta(META.lastReflowWeek)).toBe('2026-12-14')
  })

  it('snaps a mid-week plan start to its Monday', async () => {
    const s = await createPlanStore(repo).initialise({ ...input(), planStart: '2026-12-17' }, TODAY)
    expect(s.planStart).toBe('2026-12-14')
  })
})

describe('rerunSetup', () => {
  it('keeps sessions, progress and ended weeks; regenerates from the current week', async () => {
    const store = createPlanStore(repo)
    await store.initialise(input(), TODAY)
    await repo.logSession({
      date: '2026-12-14',
      section: 'QA',
      topicId: null,
      type: 'Practice',
      minutes: 60,
      attempted: 0,
      correct: 0,
      note: '',
    })
    const before = await repo.listPlanWeeks()
    const later = '2027-01-05'
    await store.rerunSetup({ ...input(), weekdayMinutes: 60 }, later)
    const after = await repo.listPlanWeeks()
    expect(await repo.listSessions()).toHaveLength(1)
    expect(after).toHaveLength(before.length)
    // weeks before 4 Jan 2027 are unchanged; later weeks use the new weekday minutes
    expect(after.find((w) => w.weekStart === '2026-12-28')).toEqual(
      before.find((w) => w.weekStart === '2026-12-28'),
    )
    const mon = (ws: string) => after.find((w) => w.weekStart === ws)!.days[0]!.minutes
    expect(mon('2027-01-04').QA + mon('2027-01-04').VARC + mon('2027-01-04').DILR).toBe(60)
    expect((await repo.getSettings())!.weekdayMinutes).toBe(60)
  })
})

describe('ensureReflow (B4)', () => {
  it('runs once per week, then not again until the next Monday', async () => {
    const store = createPlanStore(repo)
    await store.initialise(input(), TODAY)
    expect(await store.ensureReflow('2026-12-16')).toBeNull() // same week as setup
    const ran = await store.ensureReflow('2026-12-21')
    expect(ran).toMatch(/\d|plan on track/)
    expect(await repo.getMeta(META.lastReflowWeek)).toBe('2026-12-21')
    expect(await store.ensureReflow('2026-12-23')).toBeNull()
    expect(await store.ensureReflow('2026-12-28')).not.toBeNull()
  })

  it('does nothing before setup', async () => {
    expect(await createPlanStore(repo).ensureReflow(TODAY)).toBeNull()
  })

  it('moves unfinished topics into the current week', async () => {
    const store = createPlanStore(repo)
    await store.initialise(input(), TODAY)
    const text = await store.replanNow('2026-12-28') // two weeks in, nothing studied
    expect(text).toMatch(/topic/)
    expect(await repo.getMeta(META.reflowText)).toBe(text)
  })
})
