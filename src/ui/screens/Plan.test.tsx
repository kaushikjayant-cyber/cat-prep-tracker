import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Plan from './Plan'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { defaultSettingsInput } from '../../domain/validation'
import { toLocalDate } from '../../domain/dates'

const today = toLocalDate()

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await planStore.initialise(defaultSettingsInput(today), today)
})

const header = () => screen.findByTestId('week-header')

describe('Plan screen', () => {
  it('renders current week with 7 days and default Phase 1 totals', async () => {
    render(<Plan />)
    expect((await header()).textContent).toMatch(
      /^Week of .* · Phase 1 Foundation · week 1 of \d+$/,
    )
    expect(screen.getAllByTestId('plan-day')).toHaveLength(7)
    expect(screen.getByTestId('total-QA')).toHaveTextContent('405')
    expect(screen.getByTestId('total-DILR')).toHaveTextContent('310')
    expect(screen.getByTestId('total-VARC')).toHaveTextContent('245')
    expect(screen.getByTestId('total-Revision')).toHaveTextContent('120')
  })

  it('navigates next/previous and clamps at plan range', async () => {
    const user = userEvent.setup()
    render(<Plan />)
    const first = (await header()).textContent
    const prev = screen.getByRole('button', { name: 'Previous week' })
    expect(prev).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    await waitFor(async () => expect((await header()).textContent).not.toBe(first))
    expect(screen.getByTestId('week-header').textContent).toContain('week 2 of')
    await user.click(screen.getByRole('button', { name: 'This week' }))
    expect(screen.getByTestId('week-header').textContent).toBe(first)
    const next = screen.getByRole('button', { name: 'Next week' })
    for (let i = 0; i < 80 && !(next as HTMLButtonElement).disabled; i++) await user.click(next)
    expect(next).toBeDisabled()
    const m = /week (\d+) of (\d+)/.exec(screen.getByTestId('week-header').textContent ?? '')
    expect(m?.[1]).toBe(m?.[2])
  })

  it('Re-plan now shows a summary', async () => {
    const user = userEvent.setup()
    render(<Plan />)
    await header()
    await user.click(screen.getByRole('button', { name: 'Re-plan now' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toMatch(/\d|plan on track/i)
  })

  it('shows At risk callout from overflow meta', async () => {
    await repo.setMeta('overflow', [{ phaseId: 1, topicCount: 3, hours: 6.5 }])
    render(<Plan />)
    expect(await screen.findByText('3 topics / 6.5 hours over capacity')).toBeInTheDocument()
    expect(screen.getByText('At risk')).toBeInTheDocument()
  })

  it('lists due topics for a week with dueTopicIds', async () => {
    const weeks = await repo.listPlanWeeks()
    const w = weeks.find((x) => x.dueTopicIds.length > 0)!
    expect(w).toBeDefined()
    const idx = weeks.indexOf(w)
    const user = userEvent.setup()
    render(<Plan />)
    await header()
    for (let i = 0; i < idx; i++)
      await user.click(screen.getByRole('button', { name: 'Next week' }))
    const list = await screen.findByRole('list', { name: 'Due this week' })
    expect(within(list).getAllByRole('listitem').length).toBe(w.dueTopicIds.length)
  })

  it('shows logged minutes for the week', async () => {
    await repo.logSession({
      date: today,
      section: 'QA',
      topicId: null,
      type: 'Practice',
      minutes: 45,
      attempted: 0,
      correct: 0,
      note: '',
    })
    render(<Plan />)
    expect(await screen.findByText(/Logged 45 of 1080 min/)).toBeInTheDocument()
  })
})
