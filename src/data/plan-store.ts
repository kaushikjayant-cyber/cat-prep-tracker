/** Orchestrates plan creation, setup changes and the weekly re-flow against the repo (plan T15). */
import { createRepo, type Repo } from './repo'
import { baseRecord } from '../domain/ids'
import { defaultPhases } from '../domain/phases'
import { generatePlan, type PhaseOverflow } from '../domain/plan'
import { reflow } from '../domain/reflow'
import { seedTopics } from '../domain/syllabus-seed'
import { maxDate, weekStart } from '../domain/dates'
import { STAGES, type Deadline, type LocalDate, type Settings } from '../domain/types'
import type { SettingsInput } from '../domain/validation'

export const META = {
  overflow: 'overflow',
  lastReflowWeek: 'lastReflowWeek',
  reflowText: 'reflowText',
  lastBackupAt: 'lastBackupAt',
} as const

type SettingsFields = Omit<Settings, 'id' | 'createdAt' | 'updatedAt' | 'deleted'>

export function createPlanStore(repo: Repo = createRepo()) {
  async function syncSeededDeadlines(settings: Settings) {
    const existing = await repo.listDeadlines()
    const put = async (
      id: string,
      patch: Omit<Deadline, 'id' | 'createdAt' | 'updatedAt' | 'deleted'>,
    ) => {
      const prev = existing.find((d) => d.id === id)
      await repo.saveDeadline(prev ? { ...prev, ...patch } : { ...baseRecord(id), ...patch })
    }
    for (const p of settings.phases) {
      await put(`deadline-phase-${p.id}`, {
        title: `${p.name} phase ends (target: ${STAGES[p.targetStage]})`,
        date: p.to,
        kind: 'phase',
        phaseId: p.id,
        linkedTopicIds: [],
        targetStage: p.targetStage,
      })
    }
    await put('deadline-exam', {
      title: 'CAT exam day',
      date: settings.examDate,
      kind: 'exam',
      phaseId: null,
      linkedTopicIds: [],
      targetStage: null,
    })
  }

  async function storeOverflow(overflow: PhaseOverflow[]) {
    await repo.setMeta(META.overflow, overflow)
  }

  /** First run: settings, syllabus, plan and seeded deadlines. */
  async function initialise(input: SettingsInput, today: LocalDate): Promise<Settings> {
    const planStart = weekStart(input.planStart)
    const fields: SettingsFields = {
      ...input,
      planStart,
      phases: defaultPhases(planStart, input.examDate),
    }
    const settings = await repo.saveSettings(fields)
    if ((await repo.listTopics()).length === 0) await repo.addTopics(seedTopics())
    const topics = await repo.listTopics()
    const gen = generatePlan({ settings, topics, fromWeek: planStart, existingWeeks: [] })
    await repo.replacePlanWeeks(planStart, gen.weeks)
    await storeOverflow(gen.overflow)
    await syncSeededDeadlines(settings)
    await repo.setMeta(META.lastReflowWeek, weekStart(today))
    await repo.setMeta(META.reflowText, null)
    return settings
  }

  /**
   * Re-run setup with new values. Only current and future weeks are regenerated; sessions,
   * progress, mocks and ended weeks are untouched. The plan start never moves.
   */
  async function rerunSetup(input: SettingsInput, today: LocalDate): Promise<Settings> {
    const prev = await repo.getSettings()
    if (!prev) return initialise(input, today)
    const planStart = prev.planStart
    const fields: SettingsFields = {
      ...input,
      planStart,
      phases: defaultPhases(planStart, input.examDate),
    }
    const settings = await repo.saveSettings(fields)
    const topics = await repo.listTopics()
    const existingWeeks = await repo.listPlanWeeks()
    const fromWeek = maxDate(weekStart(today), planStart)
    const gen = generatePlan({ settings, topics, fromWeek, existingWeeks })
    await repo.replacePlanWeeks(fromWeek, gen.weeks)
    await storeOverflow(gen.overflow)
    await syncSeededDeadlines(settings)
    return settings
  }

  /** Runs the re-flow now; returns the summary text. */
  async function replanNow(today: LocalDate): Promise<string> {
    const settings = await repo.getSettings()
    if (!settings) return 'Set up the app first.'
    const result = reflow({
      settings,
      topics: await repo.listTopics(),
      sessions: await repo.listSessions(),
      existingWeeks: await repo.listPlanWeeks(),
      today,
    })
    await repo.replacePlanWeeks(weekStart(today), result.weeks)
    await storeOverflow(result.overflow)
    await repo.setMeta(META.reflowText, result.summary.text)
    await repo.setMeta(META.lastReflowWeek, weekStart(today))
    return result.summary.text
  }

  /** Spec B4 trigger: first open on or after each Monday. Returns text when it ran. */
  async function ensureReflow(today: LocalDate): Promise<string | null> {
    if (!(await repo.getSettings())) return null
    const last = await repo.getMeta<LocalDate>(META.lastReflowWeek)
    if (last && last >= weekStart(today)) return null
    return replanNow(today)
  }

  return { initialise, rerunSetup, replanNow, ensureReflow }
}

export type PlanStore = ReturnType<typeof createPlanStore>
export const planStore = createPlanStore()
