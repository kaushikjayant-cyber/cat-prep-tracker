import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { baseRecord } from '../../domain/ids'
import { toLocalDate } from '../../domain/dates'
import { defaultSettingsInput } from '../../domain/validation'
import { ToastProvider } from '../components/Toast'
import Mocks from './Mocks'

vi.mock('recharts', async (orig) => {
  const actual = await orig<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div data-testid="chart">{children}</div>
    ),
  }
})

const today = toLocalDate()

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await planStore.initialise(defaultSettingsInput(today), today)
})

const renderMocks = () =>
  render(
    <ToastProvider>
      <Mocks />
    </ToastProvider>,
  )

const type = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: v } })

async function fillFull(name: string, percentile: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Add mock' }))
  await user.type(screen.getByLabelText('Name'), name)
  for (const s of ['QA', 'DILR', 'VARC']) {
    type(`${s} attempted`, '20')
    type(`${s} correct`, '10')
    type(`${s} wrong`, '5')
    type(`${s} score`, '25')
  }
  type('Overall score', '75')
  if (percentile)
    fireEvent.change(screen.getByLabelText(/^Percentile/), { target: { value: percentile } })
  return user
}

const mockRec = (name: string, date: string, percentile: number | null) => ({
  ...baseRecord(),
  date,
  name,
  kind: 'Full' as const,
  sections: [{ section: 'QA' as const, attempted: 20, correct: 10, wrong: 5, score: 25 }],
  overallScore: 50,
  percentile,
  note: '',
})

describe('Mocks', () => {
  it('A30: shows an error when correct + wrong exceed attempted', async () => {
    renderMocks()
    const user = await fillFull('Mock X', '90')
    type('QA wrong', '15')
    await user.click(screen.getByRole('button', { name: 'Save mock' }))
    expect(await screen.findByText("Correct + wrong can't exceed attempted")).toBeInTheDocument()
    expect(await repo.listMocks()).toHaveLength(0)
  })

  it('saves a valid Full mock and lists it with accuracy', async () => {
    renderMocks()
    const user = await fillFull('AIMCAT 1', '91.5')
    await user.click(screen.getByRole('button', { name: 'Save mock' }))
    expect(await screen.findByText('AIMCAT 1')).toBeInTheDocument()
    expect(screen.getByText('QA accuracy 50%')).toBeInTheDocument()
    expect(screen.getByText('91.5 percentile')).toBeInTheDocument()
    expect(await repo.listMocks()).toHaveLength(1)
  })

  it('saves a Sectional mock with a single section', async () => {
    renderMocks()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add mock' }))
    await user.type(screen.getByLabelText('Name'), 'VARC sectional')
    await user.selectOptions(screen.getByLabelText('Kind'), 'Sectional')
    await user.selectOptions(screen.getByLabelText('Section'), 'VARC')
    expect(screen.queryByLabelText('QA attempted')).not.toBeInTheDocument()
    type('VARC attempted', '24')
    type('VARC correct', '18')
    type('VARC wrong', '4')
    type('VARC score', '50')
    type('Overall score', '50')
    await user.click(screen.getByRole('button', { name: 'Save mock' }))
    expect(await screen.findByText('VARC accuracy 75%')).toBeInTheDocument()
    const saved = await repo.listMocks()
    expect(saved[0]!.sections).toHaveLength(1)
    expect(saved[0]!.percentile).toBeNull()
  })

  it('shows the note for a Full mock without percentile', async () => {
    renderMocks()
    const user = await fillFull('No pct', '')
    expect(
      screen.getByText('Add the percentile to include it in your weekly score'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save mock' }))
    expect(await screen.findByText('No percentile')).toBeInTheDocument()
  })

  it('delete then Undo restores the mock', async () => {
    await repo.saveMock(mockRec('Gone', today, 80))
    renderMocks()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Delete Gone' }))
    await waitFor(() => expect(screen.queryByText('Gone')).not.toBeInTheDocument())
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Gone')).toBeInTheDocument()
  })

  it('shows count, best percentile, newest first and trends', async () => {
    await repo.saveMock(mockRec('Older', '2026-12-01', 70))
    await repo.saveMock(mockRec('Newer', '2026-12-10', 85.5))
    renderMocks()
    await screen.findByText('Newer')
    const mocksTaken = screen.getByText('Mocks taken').parentElement!
    expect(within(mocksTaken).getByText('2')).toBeInTheDocument()
    const bestCard = screen.getByText('Best percentile').parentElement!
    expect(within(bestCard).getByText('85.5')).toBeInTheDocument()
    const names = screen.getAllByText(/^(Older|Newer)$/).map((e) => e.textContent)
    expect(names).toEqual(['Newer', 'Older'])
    expect(screen.getByText('QA 50% → 50%')).toBeInTheDocument()
    expect(screen.getByTestId('chart')).toBeInTheDocument()
  })
})
