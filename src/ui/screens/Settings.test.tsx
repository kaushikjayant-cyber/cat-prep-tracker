import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { planStore } from '../../data/plan-store'
import { createBackupIO } from '../../data/backup-io'
import { toLocalDate } from '../../domain/dates'
import { icsFingerprint } from '../../domain/ics'
import { defaultSettingsInput } from '../../domain/validation'
import { ToastProvider } from '../components/Toast'
import Settings from './Settings'

const today = toLocalDate()

function renderSettings() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <Settings />
      </ToastProvider>
    </MemoryRouter>,
  )
}

async function currentFingerprint() {
  return icsFingerprint({
    plan: await repo.listPlanWeeks(),
    deadlines: await repo.listDeadlines(),
    settings: (await repo.getSettings())!,
  })
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await planStore.initialise(defaultSettingsInput(today), today)
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Settings', () => {
  it('shows saved values and phases', async () => {
    renderSettings()
    expect(await screen.findByLabelText(/Weekday minutes/)).toHaveValue(120)
    expect(screen.getByLabelText(/Exam date/)).toHaveValue('2027-11-28')
    expect(screen.getByText(/Plan start:/)).toBeInTheDocument()
    expect(await screen.findByText('Not exported yet')).toBeInTheDocument()
    expect(await screen.findByText('No backup yet')).toBeInTheDocument()
  })

  it('saves changed minutes and regenerates the plan', async () => {
    const user = userEvent.setup()
    renderSettings()
    const field = await screen.findByLabelText(/Weekday minutes/)
    await user.clear(field)
    await user.type(field, '90')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Plan updated: future weeks regenerated')).toBeInTheDocument()
    expect((await repo.getSettings())?.weekdayMinutes).toBe(90)
  })

  it('A33: flags a changed plan after an export fingerprint was recorded', async () => {
    const user = userEvent.setup()
    await repo.setMeta('lastIcsFingerprint', await currentFingerprint())
    renderSettings()
    expect(await screen.findByText('Calendar file is up to date')).toBeInTheDocument()
    const field = screen.getByLabelText(/Weekday minutes/)
    await user.clear(field)
    await user.type(field, '90')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Plan changed since last export')).toBeInTheDocument()
  })

  it('downloading the calendar stores the fingerprint', async () => {
    const user = userEvent.setup()
    renderSettings()
    await user.click(await screen.findByRole('button', { name: /Download calendar file/ }))
    await waitFor(async () =>
      expect(await repo.getMeta('lastIcsFingerprint')).toBe(await currentFingerprint()),
    )
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(await screen.findByText('Calendar file is up to date')).toBeInTheDocument()
  })

  it('export backup marks lastBackupAt', async () => {
    const user = userEvent.setup()
    renderSettings()
    await user.click(await screen.findByRole('button', { name: 'Export backup' }))
    await waitFor(async () => expect(await repo.getMeta('lastBackupAt')).toBeTruthy())
    expect(await screen.findByText('Last backup: today')).toBeInTheDocument()
  })

  it('A34: restore shows counts then replaces data after Confirm', async () => {
    const user = userEvent.setup()
    const json = await createBackupIO(repo).exportJson()
    const topicCount = (await repo.listTopics()).length
    const first = (await repo.listTopics())[0]!
    await repo.updateTopic(first.id, { name: 'Mutated' })
    renderSettings()
    const file = new File([json], 'b.json', { type: 'application/json' })
    await user.upload(await screen.findByLabelText('Restore from file'), file)
    expect(
      await screen.findByText(
        new RegExp(`replace all data on this device with:.*${topicCount} topics`),
      ),
    ).toBeInTheDocument()
    expect((await repo.listTopics()).find((t) => t.id === first.id)?.name).toBe('Mutated')
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Backup restored')).toBeInTheDocument()
    expect((await repo.listTopics()).find((t) => t.id === first.id)?.name).toBe(first.name)
  })

  it('cancel leaves data untouched', async () => {
    const user = userEvent.setup()
    const json = await createBackupIO(repo).exportJson()
    renderSettings()
    await user.upload(
      await screen.findByLabelText('Restore from file'),
      new File([json], 'b.json', { type: 'application/json' }),
    )
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
  })

  it('A35: a newer-schema file shows the reason and changes nothing', async () => {
    const user = userEvent.setup()
    const json = await createBackupIO(repo).exportJson()
    const newer = JSON.stringify({ ...JSON.parse(json), schemaVersion: 99 })
    const before = (await repo.listTopics()).length
    renderSettings()
    await user.upload(
      await screen.findByLabelText('Restore from file'),
      new File([newer], 'b.json', { type: 'application/json' }),
    )
    const alert = await screen.findByText(/newer version of the app/)
    expect(
      within(alert.closest('[role="alert"]') as HTMLElement).getByText(/version 99/),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
    expect((await repo.listTopics()).length).toBe(before)
  })

  it('Re-plan now shows the summary text', async () => {
    const user = userEvent.setup()
    renderSettings()
    await user.click(await screen.findByRole('button', { name: 'Re-plan now' }))
    await waitFor(async () => expect(await repo.getMeta('reflowText')).toBeTruthy())
    expect(await screen.findByText(String(await repo.getMeta('reflowText')))).toBeInTheDocument()
  })
})
