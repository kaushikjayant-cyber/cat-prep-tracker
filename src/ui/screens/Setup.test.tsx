import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { addDays, toLocalDate } from '../../domain/dates'
import { LOW_MINUTES_WARNING } from '../../domain/validation'
import { ToastProvider } from '../components/Toast'
import Setup from './Setup'

function renderSetup() {
  return render(
    <MemoryRouter initialEntries={['/setup']}>
      <ToastProvider>
        <Routes>
          <Route path="/setup" element={<Setup />} />
          <Route path="/" element={<p>Home</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('Setup', () => {
  it('A1: submitting defaults creates settings, plan weeks and topics, then navigates home', async () => {
    const user = userEvent.setup()
    renderSetup()
    expect(screen.getByRole('heading', { name: 'Setup' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create my plan' }))
    expect(await screen.findByText('Home')).toBeInTheDocument()
    const settings = await repo.getSettings()
    expect(settings?.examDate).toBe('2027-11-28')
    expect(settings?.weekdayMinutes).toBe(120)
    expect((await repo.listPlanWeeks()).length).toBe(50)
    expect((await repo.listTopics()).length).toBeGreaterThan(0)
  })

  it('A2: exam date 10 days away shows an error and does not save', async () => {
    const user = userEvent.setup()
    renderSetup()
    const exam = screen.getByLabelText(/Exam date/)
    await user.clear(exam)
    await user.type(exam, addDays(toLocalDate(), 10))
    await user.click(screen.getByRole('button', { name: 'Create my plan' }))
    expect(await screen.findByText('Exam date must be at least 14 days away')).toBeInTheDocument()
    expect(await repo.getSettings()).toBeUndefined()
    expect(screen.queryByText('Home')).not.toBeInTheDocument()
  })

  it('shows a non-blocking low-minutes warning and still submits', async () => {
    const user = userEvent.setup()
    renderSetup()
    for (const [label, value] of [
      [/Weekday minutes/, '15'],
      [/Saturday minutes/, '0'],
      [/Sunday minutes/, '0'],
    ] as const) {
      const el = screen.getByLabelText(label)
      await user.clear(el)
      await user.type(el, value)
    }
    expect(screen.getByText(LOW_MINUTES_WARNING)).toBeInTheDocument()
    expect(screen.getByText(/Total per week: 1\.3 hours/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create my plan' }))
    expect(await screen.findByText('Home')).toBeInTheDocument()
    expect((await repo.getSettings())?.weekdayMinutes).toBe(15)
  })

  it('an empty number field shows an error and blocks submit', async () => {
    const user = userEvent.setup()
    renderSetup()
    await user.clear(screen.getByLabelText(/Weekday minutes/))
    await user.tab()
    expect(await screen.findByText('Enter a number')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create my plan' }))
    await waitFor(() => expect(screen.getByText('Enter a number')).toBeInTheDocument())
    expect(await repo.getSettings()).toBeUndefined()
  })
})
