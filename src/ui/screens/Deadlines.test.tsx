import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { baseRecord } from '../../domain/ids'
import { addDays, toLocalDate } from '../../domain/dates'
import { defaultSettingsInput } from '../../domain/validation'
import { ToastProvider } from '../components/Toast'
import Deadlines from './Deadlines'

const today = toLocalDate()

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await planStore.initialise(defaultSettingsInput(today), today)
})

const renderScreen = () =>
  render(
    <ToastProvider>
      <Deadlines />
    </ToastProvider>,
  )

const custom = (title: string, date: string, linkedTopicIds: string[] = []) => ({
  ...baseRecord(),
  title,
  date,
  kind: 'custom' as const,
  phaseId: null,
  linkedTopicIds,
  targetStage: 2 as const,
})

describe('Deadlines', () => {
  it('lists phase deadlines and the exam, none deletable', async () => {
    renderScreen()
    expect(await screen.findByText('CAT exam day')).toBeInTheDocument()
    expect(screen.getAllByText(/phase ends/)).toHaveLength(3)
    expect(screen.getAllByText('Change phase dates in Settings')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument()
  })

  it('A31: custom deadline with linked topics and a close date is At risk', async () => {
    const qa = (await repo.listTopics()).filter((t) => t.section === 'QA' && t.packed).slice(0, 8)
    for (const t of qa) await db.topics.put({ ...t, estimateHours: 4, stage: 0 })
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Add deadline' }))
    await user.type(screen.getByLabelText('Title'), 'QA crunch')
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: addDays(today, 3) } })
    for (const t of qa) await user.click(await screen.findByLabelText(t.name))
    await user.click(screen.getByRole('button', { name: 'Save deadline' }))
    const row = (await screen.findByText('QA crunch')).closest('li')!
    expect(await within(row).findByText('At risk')).toBeInTheDocument()
    expect(within(row).getByText(/3 days left/)).toBeInTheDocument()
  })

  it('A32: a past, unfinished deadline is Missed', async () => {
    const qa = (await repo.listTopics()).find((t) => t.section === 'QA')!
    await repo.saveDeadline(custom('Old one', addDays(today, -5), [qa.id]))
    renderScreen()
    const row = (await screen.findByText('Old one')).closest('li')!
    expect(within(row).getByText('Missed')).toBeInTheDocument()
    expect(within(row).getByText(/· 5 days ago/)).toBeInTheDocument()
  })

  it('rejects a date in the past in the form', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Add deadline' }))
    await user.type(screen.getByLabelText('Title'), 'Late')
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: addDays(today, -1) } })
    await user.click(screen.getByRole('button', { name: 'Save deadline' }))
    expect(await screen.findByText("Date can't be in the past")).toBeInTheDocument()
    expect((await repo.listDeadlines()).some((d) => d.title === 'Late')).toBe(false)
  })

  it('delete a custom deadline then Undo restores it', async () => {
    await repo.saveDeadline(custom('Temp', addDays(today, 10)))
    renderScreen()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Delete Temp' }))
    await waitFor(() => expect(screen.queryByText('Temp')).not.toBeInTheDocument())
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Temp')).toBeInTheDocument()
  })
})
