import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LeaderboardRow } from '../../domain/leaderboard'
import Leaderboard from './Leaderboard'

type Hook = ReturnType<typeof import('../../leaderboard/useLeaderboard').useLeaderboard>
let lb: Hook
vi.mock('../../leaderboard/useLeaderboard', () => ({ useLeaderboard: () => lb }))
vi.mock('../../data/hooks', () => ({ useToday: () => '2026-12-16' }))

const row = (name: string, over: Partial<LeaderboardRow> = {}): LeaderboardRow => ({
  display_name: name,
  week_start: '2026-12-14',
  week_score: 50,
  overall_score: 50,
  weeks_counted: 3,
  mocks_taken: 0,
  best_mock_score: null,
  latest_mock_score: null,
  best_mock_percentile: null,
  updated_at: '2026-12-15T00:00:00Z',
  is_me: false,
  ...over,
})

const make = (over: Partial<Hook> = {}): Hook => ({
  state: 'joined',
  checking: false,
  name: 'Me',
  rows: [],
  loading: false,
  error: null,
  fetchedAt: new Date('2026-12-16T10:30:00'),
  join: vi.fn().mockResolvedValue({ ok: true }),
  leave: vi.fn().mockResolvedValue({ ok: true }),
  refresh: vi.fn().mockResolvedValue(undefined),
  ...over,
})

const renderIt = () =>
  render(
    <MemoryRouter>
      <Leaderboard />
    </MemoryRouter>,
  )

beforeEach(() => {
  lb = make()
})

describe('Leaderboard screen', () => {
  it('says it is not set up when sync is not configured', () => {
    lb = make({ state: 'not-configured' })
    renderIt()
    expect(screen.getByText(/not set up yet/i)).toBeInTheDocument()
  })

  it('asks to sign in on Account when signed out', () => {
    lb = make({ state: 'signed-out' })
    renderIt()
    expect(screen.getByText('Sign in on Account to join')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Account' })).toHaveAttribute('href', '/account')
  })

  it('lists exactly what is shared and not shared, and validates the name live', async () => {
    lb = make({ state: 'not-joined' })
    renderIt()
    expect(screen.getByText('What will be shared')).toBeInTheDocument()
    expect(screen.getByText(/Your email address/)).toBeInTheDocument()
    const join = screen.getByRole('button', { name: 'Join leaderboard' })
    expect(join).toBeDisabled()
    const input = screen.getByLabelText(/Display name/)
    await userEvent.type(input, 'ab')
    expect(screen.getByRole('alert')).toHaveTextContent('at least 3')
    expect(join).toBeDisabled()
    await userEvent.clear(input)
    await userEvent.type(input, 'Admin')
    expect(screen.getByRole('alert')).toHaveTextContent('different name')
    await userEvent.clear(input)
    await userEvent.type(input, 'Asha K')
    expect(screen.queryByRole('alert')).toBeNull()
    await userEvent.click(join)
    expect(lb.join).toHaveBeenCalledWith('Asha K')
  })

  it('shows a server error such as a taken name', async () => {
    lb = make({
      state: 'not-joined',
      join: vi.fn().mockResolvedValue({ ok: false, error: 'That name is taken, try another' }),
    })
    renderIt()
    await userEvent.type(screen.getByLabelText(/Display name/), 'Asha')
    await userEvent.click(screen.getByRole('button', { name: 'Join leaderboard' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken, try another')
  })

  it('shows the empty state', () => {
    renderIt()
    expect(screen.getByText('Be the first on the board')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
  })

  it('ranks with ties, filters stale weeks, and highlights You', async () => {
    lb = make({
      rows: [
        row('Zed', { week_score: 80, overall_score: 60 }),
        row('Me', { week_score: 80, overall_score: 90, is_me: true }),
        row('Old', { week_score: 99, week_start: '2026-12-07', overall_score: 70 }),
        row('Low', { week_score: 10, overall_score: 20 }),
      ],
    })
    renderIt()
    let items = within(screen.getByRole('list', { name: 'Rankings' })).getAllByRole('listitem')
    expect(items.map((i) => i.textContent)).toEqual(['1MeYou80.0', '1Zed80.0', '3Low10.0'])
    expect(within(items[0]!).getByText('You')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Overall' }))
    items = within(screen.getByRole('list', { name: 'Rankings' })).getAllByRole('listitem')
    expect(items.map((i) => i.textContent?.slice(0, 5))).toEqual([
      '1MeYo',
      '2Old3',
      '3Zed3',
      '4Low3',
    ])
  })

  it('mocks tab excludes people without a full mock', async () => {
    lb = make({
      rows: [
        row('NoMock'),
        row('Ace', { best_mock_score: 140, mocks_taken: 2, best_mock_percentile: 97.5 }),
      ],
    })
    renderIt()
    await userEvent.click(screen.getByRole('tab', { name: 'Mocks' }))
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Ace')
    expect(items[0]).toHaveTextContent('140')
    expect(items[0]).toHaveTextContent('97.5%ile')
  })

  it('pins your row below when you are outside the top 20', async () => {
    const others = Array.from({ length: 25 }, (_, i) =>
      row(`P${String(i).padStart(2, '0')}`, { week_score: 90 - i }),
    )
    lb = make({ rows: [...others, row('Me', { week_score: 5, is_me: true })] })
    renderIt()
    expect(screen.getByText('Your position')).toBeInTheDocument()
    const main = within(screen.getByRole('list', { name: 'Rankings' }))
    expect(main.getAllByRole('listitem')).toHaveLength(20)
    expect(main.queryByText('Me')).toBeNull()
    expect(screen.getByText('Me')).toBeInTheDocument()
    expect(screen.getByText('26')).toBeInTheDocument()
  })

  it('refreshes on demand', async () => {
    renderIt()
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(lb.refresh).toHaveBeenCalled()
  })

  it('asks for confirmation before leaving, and can be cancelled', async () => {
    renderIt()
    await userEvent.click(screen.getByRole('button', { name: 'Leave leaderboard' }))
    expect(lb.leave).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep me on the board' }))
    expect(screen.getByRole('button', { name: 'Leave leaderboard' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Leave leaderboard' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, remove me' }))
    expect(lb.leave).toHaveBeenCalledTimes(1)
  })
})
