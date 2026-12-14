import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LogSessionSheet } from './LogSession'
import { ToastProvider } from '../components/Toast'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { addDays, toLocalDate } from '../../domain/dates'
import { defaultSettingsInput } from '../../domain/validation'

const today = toLocalDate()

async function seed() {
  await Promise.all(db.tables.map((t) => t.clear()))
  await planStore.initialise(defaultSettingsInput(today), today)
}

function setup(editId: string | null = null) {
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(
    <ToastProvider>
      <LogSessionSheet editId={editId} onClose={onClose} />
    </ToastProvider>,
  )
  return { user, onClose }
}

const ready = () => screen.findByRole('button', { name: 'Save' })
const sessions = () => db.sessions.toArray()

async function addSession(
  minutes: number,
  over: Partial<Parameters<typeof repo.logSession>[0]> = {},
) {
  return repo.logSession({
    date: today,
    section: 'QA',
    topicId: null,
    type: 'Practice',
    minutes,
    attempted: 0,
    correct: 0,
    note: '',
    ...over,
  })
}

beforeEach(seed)

describe('LogSessionSheet', () => {
  it('Save is disabled until minutes are chosen, and 45 is not preselected', async () => {
    const { user } = setup()
    const save = await ready()
    expect(save).toBeDisabled()
    expect(screen.getByRole('button', { name: '45 minutes' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await user.click(screen.getByRole('button', { name: '45 minutes' }))
    expect(save).toBeEnabled()
  })

  it('A10: chip + Save logs one Practice session in the default section', async () => {
    const { user, onClose } = setup()
    await ready()
    const section = (['QA', 'DILR', 'VARC'] as const).find(
      (s) => screen.getByRole('button', { name: s }).getAttribute('aria-pressed') === 'true',
    )
    expect(section).toBeDefined()
    await user.click(screen.getByRole('button', { name: '45 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const rows = await sessions()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ minutes: 45, type: 'Practice', section, date: today })
    expect(await screen.findByText(`Logged 45 min of ${section}`)).toBeInTheDocument()
  })

  it('defaults the topic to the first planned topic for the chosen section', async () => {
    setup()
    await ready()
    const pressed = (['QA', 'DILR', 'VARC'] as const).find(
      (s) => screen.getByRole('button', { name: s }).getAttribute('aria-pressed') === 'true',
    )!
    const week = (await db.planWeeks.toArray())[0]!
    const expected = week.assignments.find((a) => a.section === pressed)?.topicId ?? ''
    expect(screen.getByLabelText('Topic')).toHaveValue(expected)
  })

  it('A11: correct greater than attempted shows an error and saves nothing', async () => {
    const { user, onClose } = setup()
    await ready()
    await user.click(screen.getByRole('button', { name: '30 minutes' }))
    await user.clear(screen.getByLabelText('Attempted'))
    await user.type(screen.getByLabelText('Attempted'), '5')
    await user.clear(screen.getByLabelText('Correct'))
    await user.type(screen.getByLabelText('Correct'), '8')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText("Correct can't be more than attempted")).toBeInTheDocument()
    expect(await sessions()).toHaveLength(0)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('A12: over 16 hours for one day shows an alert and saves nothing more', async () => {
    await addSession(600)
    await addSession(300)
    const { user, onClose } = setup()
    await ready()
    await user.click(screen.getByRole('button', { name: '90 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That's over 16 hours for one day")
    expect(await sessions()).toHaveLength(2)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('A13: date max is today and a future date is rejected', async () => {
    const { user } = setup()
    await ready()
    const date = screen.getByLabelText('Date')
    expect(date).toHaveAttribute('max', today)
    expect(date).toHaveValue(today)
    fireEvent.change(date, { target: { value: addDays(today, 1) } })
    await user.click(screen.getByRole('button', { name: '30 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText("Date can't be in the future")).toBeInTheDocument()
    expect(await sessions()).toHaveLength(0)
  })

  it('offers Mark Learned for a not-started topic and sets stage 1', async () => {
    const { user } = setup()
    await ready()
    const topicId = (screen.getByLabelText('Topic') as HTMLSelectElement).value
    expect(topicId).not.toBe('')
    expect((await db.topics.get(topicId))!.stage).toBe(0)
    await user.click(screen.getByRole('button', { name: '30 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(await screen.findByRole('button', { name: 'Mark Learned' }))
    await waitFor(async () => expect((await db.topics.get(topicId))!.stage).toBe(1))
  })

  it('A14: Delete soft-deletes and Undo restores', async () => {
    const s = await addSession(40)
    const { user, onClose } = setup(s.id)
    await ready()
    expect(screen.getByLabelText('Minutes (5 to 600)')).toHaveValue(40)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect((await db.sessions.get(s.id))!.deleted).toBe(true)
    const toast = await screen.findByRole('status')
    await user.click(within(toast).getByRole('button', { name: 'Undo' }))
    await waitFor(async () => expect((await db.sessions.get(s.id))!.deleted).toBe(false))
  })

  it('A15: editing minutes persists via updateSession', async () => {
    const s = await addSession(40)
    const { user, onClose } = setup(s.id)
    await ready()
    await user.click(screen.getByRole('button', { name: '60 minutes' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const rows = await sessions()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.minutes).toBe(60)
  })
})
