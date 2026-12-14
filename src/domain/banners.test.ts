import { MAX_BANNERS, pickBanners, type BannerState } from './banners'

const base: BannerState = {
  deadlines: [],
  streak: {
    current: 0,
    longest: 0,
    tokenUsedThisWeek: false,
    tokenAvailable: true,
    qualifiesToday: false,
    minutesToKeep: 60,
  },
  brokenBests: [],
  reflowText: null,
  daysSinceBackup: 1,
  comparison: null,
}
const all: BannerState = {
  deadlines: [
    {
      title: 'Phase 1 ends',
      status: 'At risk',
      daysLeft: 20,
      detail: '3 topics / 6.5 hours over capacity',
    },
  ],
  streak: { ...base.streak, current: 12, minutesToKeep: 45 },
  brokenBests: [{ key: 'highestWeeklyScore', old: 70, value: 85 }],
  reflowText: '3 topics moved into this week and next',
  daysSinceBackup: 9,
  comparison: { verdict: 'Ahead', diff: 3.5 },
}

describe('pickBanners', () => {
  it('returns nothing when there is nothing to say', () => {
    expect(pickBanners(base)).toEqual([])
  })

  it('caps at 3 and follows priority: deadline, streak, best, reflow, backup, verdict', () => {
    const b = pickBanners(all)
    expect(b).toHaveLength(MAX_BANNERS)
    expect(b.map((x) => x.kind)).toEqual(['deadline', 'streak', 'best'])
  })

  it('every banner text contains a number (C10)', () => {
    const everything = pickBanners({ ...all, deadlines: [], streak: base.streak, brokenBests: [] })
    for (const state of [all, { ...all, deadlines: [], brokenBests: [], streak: base.streak }]) {
      for (const b of pickBanners(state)) expect(b.text).toMatch(/\d/)
    }
    expect(everything.every((b) => /\d/.test(b.text))).toBe(true)
  })

  it('A36: backup reminder after more than 7 days, not at exactly 7', () => {
    expect(pickBanners({ ...base, daysSinceBackup: 8 })[0]).toMatchObject({ kind: 'backup' })
    expect(pickBanners({ ...base, daysSinceBackup: 7 })).toEqual([])
    expect(pickBanners({ ...base, daysSinceBackup: null })[0]!.kind).toBe('backup')
  })

  it('deadline banner for at-risk and for on-track within 7 days, not for far-off ones', () => {
    const d = (status: 'On track' | 'At risk' | 'Done' | 'Missed', daysLeft: number) => ({
      title: 'T',
      status,
      daysLeft,
      detail: '2 topics left',
    })
    expect(pickBanners({ ...base, deadlines: [d('On track', 5)] })[0]!.kind).toBe('deadline')
    expect(pickBanners({ ...base, deadlines: [d('On track', 30)] })).toEqual([])
    expect(pickBanners({ ...base, deadlines: [d('Done', 2), d('Missed', -3)] })).toEqual([])
    const picked = pickBanners({ ...base, deadlines: [d('On track', 2), d('At risk', 40)] })
    expect(picked[0]!.text).toContain('at risk')
  })

  it('A28: streak banner shows minutes to keep, only when a streak exists and today is not done', () => {
    const s = { ...base.streak, current: 5, minutesToKeep: 30 }
    expect(pickBanners({ ...base, streak: s })[0]!.text).toBe('30 min more keeps your 5-day streak')
    expect(
      pickBanners({ ...base, streak: { ...s, qualifiesToday: true, minutesToKeep: 0 } }),
    ).toEqual([])
    expect(pickBanners({ ...base, streak: { ...s, current: 0 } })).toEqual([])
  })

  it('A29: best banner shows old and new values', () => {
    expect(pickBanners({ ...base, brokenBests: all.brokenBests })[0]!.text).toBe(
      'New best weekly score: 85 (was 70)',
    )
  })

  it('verdict banners: Ahead, Behind, Level; none for Baseline', () => {
    const v = (verdict: 'Ahead' | 'Behind' | 'Level' | 'Baseline', diff: number | null) =>
      pickBanners({ ...base, comparison: { verdict, diff } })
    expect(v('Ahead', 3.5)[0]!.text).toBe('3.5 points ahead of last week at this point')
    expect(v('Behind', -4)[0]!.text).toBe('4 points behind last week at this point')
    expect(v('Level', 2.9)[0]!.text).toBe('Level with last week (+2.9 points)')
    expect(v('Baseline', null)).toEqual([])
  })

  it('re-plan banner is hidden when nothing moved', () => {
    expect(pickBanners({ ...base, reflowText: 'No topics to move; plan on track.' })).toEqual([])
    expect(pickBanners({ ...base, reflowText: '2 topics moved into this week' })[0]!.kind).toBe(
      'reflow',
    )
  })
})
