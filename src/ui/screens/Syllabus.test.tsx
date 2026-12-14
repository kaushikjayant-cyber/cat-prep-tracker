import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Syllabus from './Syllabus'
import { ToastProvider } from '../components/Toast'
import { db } from '../../data/db'
import { repo } from '../../data/repo'
import { seedTopics } from '../../domain/syllabus-seed'
import type { Topic } from '../../domain/types'

function setup() {
  return render(
    <ToastProvider>
      <Syllabus />
    </ToastProvider>,
  )
}

async function topicByName(name: string): Promise<Topic> {
  const t = (await repo.listTopics()).find((x) => x.name === name)
  if (!t) throw new Error(`no topic ${name}`)
  return t
}

async function logSessionFor(topic: Topic) {
  await repo.logSession({
    date: '2026-12-10',
    section: topic.section,
    topicId: topic.id,
    type: 'Practice',
    minutes: 30,
    attempted: 0,
    correct: 0,
    note: '',
  })
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await repo.addTopics(seedTopics())
})

describe('Syllabus', () => {
  it('renders QA topics grouped and switches tabs', async () => {
    const user = userEvent.setup()
    setup()
    const qa = await screen.findByRole('tab', { name: 'QA' })
    expect(qa).toHaveAttribute('aria-selected', 'true')
    await screen.findByLabelText('Stage for Percentages')
    const qaTopics = (await repo.listTopics()).filter((t) => t.section === 'QA')
    expect(qaTopics).toHaveLength(31)
    expect(screen.getAllByLabelText(/^Stage for /)).toHaveLength(31)
    expect(screen.getAllByText(/at Practised or beyond/).length).toBeGreaterThan(1)

    await user.click(screen.getByRole('tab', { name: 'DILR' }))
    expect(screen.getByRole('tab', { name: 'DILR' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByLabelText('Stage for Percentages')).not.toBeInTheDocument()
  })

  it('computes readiness as average stage / 5', async () => {
    const t = await topicByName('Percentages')
    await repo.setStage(t.id, 5, '2026-12-14')
    setup()
    await screen.findByText('Readiness 3%')
  })

  it('records backward stage moves (A16)', async () => {
    const user = userEvent.setup()
    setup()
    const select = await screen.findByLabelText('Stage for Percentages')
    await user.selectOptions(select, 'Practised')
    await screen.findByText('Percentages: Not started → Practised')
    await user.selectOptions(select, 'Learned')
    await screen.findByText('Percentages: Practised → Learned')
    const t = await topicByName('Percentages')
    expect(t.stage).toBe(1)
    const events = await repo.listStageEvents()
    expect(events.map((e) => [e.from, e.to]).sort()).toEqual([
      [0, 2],
      [2, 1],
    ])
  })

  it('offers only Hide for a custom topic with sessions (A17)', async () => {
    const user = userEvent.setup()
    const c = await repo.addCustomTopic({
      section: 'QA',
      group: 'Extras',
      name: 'Used topic',
      estimateHours: 2,
    })
    await logSessionFor(c)
    setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Used topic' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Hide' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(within(dialog).getByText('Has sessions, so it can only be hidden')).toBeInTheDocument()
  })

  it('deletes a custom topic without sessions', async () => {
    const user = userEvent.setup()
    await repo.addCustomTopic({ section: 'QA', group: 'Extras', name: 'Temp', estimateHours: 2 })
    setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Temp' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await user.click(within(dialog).getByRole('button', { name: 'Confirm delete' }))
    await waitFor(() => expect(screen.queryByLabelText('Stage for Temp')).not.toBeInTheDocument())
    expect((await repo.listTopics()).some((t) => t.name === 'Temp')).toBe(false)
  })

  it('offers no Delete for built-in topics', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Edit Percentages' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Hide' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('rejects a duplicate topic name', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Add topic' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Group'), 'Arithmetic')
    await user.type(within(dialog).getByLabelText('Name'), 'percentages')
    await user.click(within(dialog).getByRole('button', { name: 'Save topic' }))
    expect(
      await within(dialog).findByText('A topic with this name already exists in QA'),
    ).toBeInTheDocument()
    expect(await repo.listTopics()).toHaveLength(seedTopics().length)
  })

  it('adds a custom topic', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Add topic' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Group'), 'Arithmetic')
    await user.type(within(dialog).getByLabelText('Name'), 'Brand new')
    await user.clear(within(dialog).getByLabelText('Estimate (hours)'))
    await user.type(within(dialog).getByLabelText('Estimate (hours)'), '2.5')
    await user.click(within(dialog).getByRole('button', { name: 'Save topic' }))
    await screen.findByLabelText('Stage for Brand new')
    const t = await topicByName('Brand new')
    expect(t).toMatchObject({
      custom: true,
      section: 'QA',
      group: 'Arithmetic',
      estimateHours: 2.5,
    })
  })

  it('hides and unhides a topic, excluding hidden from readiness', async () => {
    const user = userEvent.setup()
    const t = await topicByName('Percentages')
    await repo.setStage(t.id, 5, '2026-12-14')
    setup()
    await screen.findByText('Readiness 3%')
    await user.click(await screen.findByRole('button', { name: 'Edit Percentages' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Hide' }))
    // 30 visible QA topics, all stage 0
    await screen.findByText('Readiness 0%')
    const hiddenSection = (await screen.findByText(/Hidden topics/)).closest('details')!
    expect(within(hiddenSection).getByText('Percentages')).toBeInTheDocument()

    await user.click(within(hiddenSection).getByRole('button', { name: 'Unhide' }))
    await screen.findByText('Readiness 3%')
    expect(screen.queryByText(/Hidden topics/)).not.toBeInTheDocument()
    expect((await topicByName('Percentages')).hidden).toBe(false)
  })
})
