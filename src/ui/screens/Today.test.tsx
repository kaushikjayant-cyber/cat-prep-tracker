import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DerivedState } from '../../data/derive'
import type { ScoreBreakdown } from '../../domain/types'
import { ScoreCompare } from '../components/ScoreCompare'
import Today from './Today'

const open = vi.fn()
vi.mock('../log-sheet', () => ({ useLogSheet: () => ({ open }) }))
let state: DerivedState | null | undefined
vi.mock('../../data/hooks', () => ({ useAppState: () => state }))

export const bd = (score: number): ScoreBreakdown => ({
  weekStart: '2026-12-14',
  throughDay: 3,
  effort: 90,
  coverage: 80,
  results: 70,
  weights: { effort: 0.4, coverage: 0.3, results: 0.3 },
  score,
  raw: {
    minutesLogged: 180,
    minutesPlanned: 200,
    netStageMoves: 2,
    plannedStageMoves: 3,
    attempted: 40,
    correct: 30,
    accuracy: 75,
    mocks: 1,
    avgPercentile: 90,
  },
})

const compare = (cur: number, prev: number | null, verdict: 'Ahead' | 'Level' | 'Baseline') =>
  render(
    <ScoreCompare
      current={bd(cur)}
      previous={prev === null ? null : bd(prev)}
      verdict={verdict}
      diff={prev === null ? null : Math.round((cur - prev) * 10) / 10}
      throughDayLabel="Wednesday"
    />,
  )

describe('ScoreCompare', () => {
  it('A21 shows Ahead and +3.5', () => {
    compare(85, 81.5, 'Ahead')
    expect(screen.getByText('Ahead')).toBeInTheDocument()
    expect(screen.getByText('+3.5')).toBeInTheDocument()
    expect(screen.getByText(/through Wednesday/i)).toBeInTheDocument()
  })
  it('A22 shows Level for +2.9', () => {
    compare(84.4, 81.5, 'Level')
    expect(screen.getByText('Level')).toBeInTheDocument()
    expect(screen.getByText('+2.9')).toBeInTheDocument()
  })
  it('A23 shows baseline with no verdict', () => {
    compare(50, null, 'Baseline')
    expect(screen.getByText('Baseline week')).toBeInTheDocument()
    expect(screen.queryByText('Ahead')).toBeNull()
  })
  it('toggles the breakdown', async () => {
    compare(85, 81.5, 'Ahead')
    expect(screen.queryByText(/Effort/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /how is this calculated/i }))
    expect(screen.getAllByText('Effort')).toHaveLength(2)
    expect(screen.getAllByText(/180 of 200 min/)).toHaveLength(2)
  })
})

const base = (): DerivedState => ({
  today: '2026-12-16',
  weekStart: '2026-12-14',
  daysToExam: 335,
  thisWeek: bd(85),
  lastWeek: bd(81.5),
  comparison: { verdict: 'Ahead', diff: 3.5 },
  streak: {
    current: 4,
    longest: 9,
    tokenUsedThisWeek: false,
    tokenAvailable: true,
    qualifiesToday: false,
    minutesToKeep: 30,
  },
  history: [],
  bests: {
    highestWeeklyScore: null,
    mostMinutesInWeek: null,
    mostStageMovesInWeek: null,
    longestStreak: null,
    bestPercentile: null,
    bestSectionAccuracy: null,
  },
  deadlines: [],
  todayPlan: {
    date: '2026-12-16',
    minutes: { QA: 60, DILR: 30, VARC: 0, Revision: 0 },
    label: 'Regular day',
  },
  todayTopics: [
    { topicId: 'a', name: 'Percentages', section: 'QA', minutes: 60 },
    { topicId: 'b', name: 'Reading Comp', section: 'VARC', minutes: 60 },
  ],
  todayMinutes: 45,
  banners: [],
  daysSinceBackup: 1,
})

const renderToday = () =>
  render(
    <MemoryRouter>
      <Today />
    </MemoryRouter>,
  )

describe('Today', () => {
  beforeEach(() => {
    state = base()
    open.mockClear()
  })

  it('shows days to exam, plan, progress, relevant topics and opens the log sheet', async () => {
    renderToday()
    expect(screen.getByText('335 days to CAT')).toBeInTheDocument()
    expect(screen.getByText('45 of 90 min logged')).toBeInTheDocument()
    expect(screen.getByText('Percentages')).toBeInTheDocument()
    expect(screen.queryByText('Reading Comp')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Log a session' }))
    expect(open).toHaveBeenCalled()
  })

  it('A28 shows minutes to keep the streak', () => {
    renderToday()
    expect(screen.getByText('30 min more keeps your streak')).toBeInTheDocument()
  })

  it('shows Streak safe today when qualified', () => {
    state = { ...base(), streak: { ...base().streak, qualifiesToday: true, minutesToKeep: 0 } }
    renderToday()
    expect(screen.getByText('Streak safe today')).toBeInTheDocument()
  })

  it('renders banners incl. A36 backup reminder', () => {
    state = {
      ...base(),
      banners: [
        { kind: 'streak', tone: 'warn', text: '30 min more keeps your 4-day streak' },
        { kind: 'reflow', tone: 'info', text: 'Moved 2 topics' },
        { kind: 'backup', tone: 'info', text: 'No backup yet: export one today' },
      ],
    }
    renderToday()
    expect(screen.getByRole('list', { name: 'Notices' }).children).toHaveLength(3)
    expect(screen.getByText(/No backup yet/)).toBeInTheDocument()
  })

  it('handles loading and unset states', () => {
    state = undefined
    const { unmount } = renderToday()
    expect(screen.getByText(/Loading/)).toBeInTheDocument()
    unmount()
    state = null
    const { container } = renderToday()
    expect(container).toBeEmptyDOMElement()
  })
})
