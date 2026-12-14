import { defaultPhases, phaseForDate, phaseForWeek } from './phases'

describe('defaultPhases', () => {
  const phases = defaultPhases('2026-12-14', '2027-11-28')

  it('builds the three default phases', () => {
    expect(phases).toEqual([
      { id: 1, name: 'Foundation', from: '2026-12-14', to: '2027-04-30', targetStage: 2 },
      { id: 2, name: 'Practice', from: '2027-05-01', to: '2027-08-31', targetStage: 3 },
      { id: 3, name: 'Mock', from: '2027-09-01', to: '2027-11-27', targetStage: 4 },
    ])
  })

  it.each([
    ['2027-04-26', 1],
    ['2027-05-03', 2],
    ['2027-08-30', 2],
    ['2027-09-06', 3],
  ] as const)('week of %s belongs to phase %i', (monday, id) => {
    expect(phaseForWeek(phases, monday).id).toBe(id)
  })

  it('a week belongs to the phase containing its Monday (mid-week date)', () => {
    // Fri 2027-04-30's week starts Mon 2027-04-26 → phase 1; Sun 2027-05-02 likewise.
    expect(phaseForWeek(phases, '2027-05-02').id).toBe(1)
  })

  it('exam-day boundary: day before exam is phase 3, dates outside clamp', () => {
    expect(phaseForDate(phases, '2027-11-27').id).toBe(3)
    expect(phaseForDate(phases, '2027-11-28').id).toBe(3)
    expect(phaseForDate(phases, '2026-12-01').id).toBe(1)
  })

  it('late start drops phase 1 and starts phase 2 at planStart', () => {
    const late = defaultPhases('2027-06-07', '2027-11-28')
    expect(late.map((p) => p.id)).toEqual([2, 3])
    expect(late[0]).toMatchObject({ from: '2027-06-07', to: '2027-08-31' })
    expect(late[1]).toMatchObject({ from: '2027-09-01', to: '2027-11-27' })
  })

  it('very late start keeps only phase 3 from planStart', () => {
    const late = defaultPhases('2027-09-13', '2027-11-28')
    expect(late).toEqual([
      { id: 3, name: 'Mock', from: '2027-09-13', to: '2027-11-27', targetStage: 4 },
    ])
  })
})
