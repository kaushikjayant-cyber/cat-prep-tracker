import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DerivedState } from '../../data/derive'
import type { ScoreBreakdown } from '../../domain/types'
import Scoreboard from './Scoreboard'

vi.mock('recharts', async (orig) => ({
  ...(await orig<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div style={{ width: 400, height: 200 }}>{children}</div>
  ),
}))
let state: DerivedState | null | undefined
vi.mock('../../data/hooks', () => ({ useAppState: () => state }))

const bd = (ws: string, score: number, minutes: number, moves: number): ScoreBreakdown => ({
  weekStart: ws,
  throughDay: 7,
  effort: 90,
  coverage: 80,
  results: null,
  weights: { effort: 0.57, coverage: 0.43, results: 0 },
  score,
  raw: {
    minutesLogged: minutes,
    minutesPlanned: 600,
    netStageMoves: moves,
    plannedStageMoves: 4,
    attempted: 0,
    correct: 0,
    accuracy: null,
    mocks: 0,
    avgPercentile: null,
  },
})

const base = (): DerivedState => ({
  today: '2026-12-30',
  weekStart: '2026-12-28',
  daysToExam: 300,
  thisWeek: bd('2026-12-28', 60, 100, 1),
  lastWeek: bd('2026-12-21', 70, 90, 1),
  comparison: { verdict: 'Behind', diff: -10 },
  streak: {
    current: 0,
    longest: 0,
    tokenUsedThisWeek: false,
    tokenAvailable: true,
    qualifiesToday: false,
    minutesToKeep: 60,
  },
  history: [
    { weekStart: '2026-12-14', score: bd('2026-12-14', 80, 500, 4) },
    { weekStart: '2026-12-21', score: bd('2026-12-21', 90, 550, 2) },
  ],
  bests: {
    highestWeeklyScore: { value: 90, date: '2026-12-21' },
    mostMinutesInWeek: null,
    mostStageMovesInWeek: null,
    longestStreak: null,
    bestPercentile: null,
    bestSectionAccuracy: null,
  },
  deadlines: [],
  todayPlan: undefined,
  todayTopics: [],
  todayMinutes: 0,
  banners: [],
  daysSinceBackup: 0,
})

const go = () =>
  render(
    <MemoryRouter>
      <Scoreboard />
    </MemoryRouter>,
  )

describe('Scoreboard', () => {
  beforeEach(() => {
    state = base()
  })

  it('lists every completed week', () => {
    go()
    const list = screen.getByRole('list', { name: 'Completed weeks' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getByText(/80\.0 · 500 min · 4 moves/)).toBeInTheDocument()
  })

  it('compares two picked weeks', async () => {
    go()
    await userEvent.selectOptions(screen.getByLabelText('Week A'), '2026-12-14')
    await userEvent.selectOptions(screen.getByLabelText('Week B'), '2026-12-21')
    expect(within(screen.getByTestId('compare-a')).getByText('80.0')).toBeInTheDocument()
    expect(within(screen.getByTestId('compare-b')).getByText('90.0')).toBeInTheDocument()
    expect(screen.getByText('Week of 14 Dec covered 2 more topics')).toBeInTheDocument()
  })

  it('shows bests with dates and Not set yet', () => {
    go()
    expect(screen.getByText('90 · 21 Dec')).toBeInTheDocument()
    expect(screen.getAllByText('Not set yet')).toHaveLength(5)
  })

  it('shows the empty state', () => {
    state = { ...base(), history: [] }
    go()
    expect(screen.getByText('Your first weekly score appears after Sunday')).toBeInTheDocument()
  })
})
