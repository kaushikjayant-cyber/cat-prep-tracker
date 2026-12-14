import {
  addDays,
  dayOfWeek,
  daysBetween,
  eachDay,
  isFuture,
  isLocalDate,
  isWeekend,
  toLocalDate,
  weekDays,
  weekStart,
  weekStartsBetween,
} from './dates'

describe('dates', () => {
  it('14 Dec 2026 is a Monday (plan week 1)', () => {
    expect(dayOfWeek('2026-12-14')).toBe(1)
  })

  it.each([
    ['2026-12-14', 1],
    ['2026-12-15', 2],
    ['2026-12-16', 3],
    ['2026-12-17', 4],
    ['2026-12-18', 5],
    ['2026-12-19', 6],
    ['2026-12-20', 7],
  ] as const)('dayOfWeek(%s) = %i', (d, n) => {
    expect(dayOfWeek(d)).toBe(n)
  })

  it('Monday maps to itself, Sunday to the previous Monday', () => {
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(weekStart('2026-12-21')).toBe('2026-12-21')
  })

  it('handles the year boundary: 28 Dec 2026 to 3 Jan 2027 is one week', () => {
    expect(weekStart('2027-01-03')).toBe('2026-12-28')
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })

  it('placeholder exam date 28 Nov 2027 is a Sunday', () => {
    expect(dayOfWeek('2027-11-28')).toBe(7)
    expect(isWeekend('2027-11-28')).toBe(true)
  })

  it('adds days across months and leap-free Februaries', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(daysBetween('2026-12-14', '2027-11-28')).toBe(349)
  })

  it('lists days and week starts inclusively', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toHaveLength(4)
    expect(eachDay('2027-01-02', '2026-12-30')).toEqual([])
    expect(weekStartsBetween('2026-12-16', '2027-01-04')).toEqual([
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
      '2027-01-04',
    ])
  })

  it('validates local date strings', () => {
    expect(isLocalDate('2027-02-28')).toBe(true)
    expect(isLocalDate('2027-02-29')).toBe(false)
    expect(isLocalDate('2027-2-1')).toBe(false)
  })

  it('formats device-local dates and compares future days', () => {
    expect(toLocalDate(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05')
    expect(isFuture('2027-01-06', '2027-01-05')).toBe(true)
    expect(isFuture('2027-01-05', '2027-01-05')).toBe(false)
  })
})
