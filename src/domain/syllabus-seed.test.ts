import { SYLLABUS_SEED, seedTopics } from './syllabus-seed'
import type { Section } from './types'

const bySection = (s: Section) => SYLLABUS_SEED.filter((t) => t.section === s)
const packedHours = (s: Section) =>
  bySection(s)
    .filter((t) => t.packed)
    .reduce((a, t) => a + t.estimateHours, 0)

describe('syllabus seed', () => {
  it('has 31 QA, 12 DILR and 6 VARC topics', () => {
    expect(bySection('QA')).toHaveLength(31)
    expect(bySection('DILR')).toHaveLength(12)
    expect(bySection('VARC')).toHaveLength(6)
  })

  it('packed estimates total QA 124 h, DILR 72 h, VARC 20 h', () => {
    expect(packedHours('QA')).toBe(124)
    expect(packedHours('DILR')).toBe(72)
    expect(packedHours('VARC')).toBe(20)
  })

  it('Reading Comprehension is a daily habit: unpacked, 0 h', () => {
    const rc = SYLLABUS_SEED.find((t) => t.name === 'Reading Comprehension')
    expect(rc).toMatchObject({ section: 'VARC', group: 'Reading', packed: false, estimateHours: 0 })
    expect(SYLLABUS_SEED.filter((t) => !t.packed)).toHaveLength(1)
  })

  it('keeps "Linear & circular arrangements" as one topic', () => {
    expect(SYLLABUS_SEED.some((t) => t.name === 'Linear & circular arrangements')).toBe(true)
  })

  it('names are unique within each section', () => {
    for (const s of ['QA', 'DILR', 'VARC'] as const) {
      const names = bySection(s).map((t) => t.name)
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('follows syllabus order: QA Arithmetic first, VARC Verbal Ability last', () => {
    expect(SYLLABUS_SEED[0]).toMatchObject({
      section: 'QA',
      group: 'Arithmetic',
      name: 'Percentages',
    })
    expect(SYLLABUS_SEED.at(-1)).toMatchObject({ section: 'VARC', name: 'Sentence placement' })
  })
})

describe('seedTopics', () => {
  const at = '2026-12-14T00:00:00.000Z'
  const topics = seedTopics(at)

  it('gives unique ids, ascending order, stage 0 and default flags', () => {
    expect(topics).toHaveLength(SYLLABUS_SEED.length)
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length)
    topics.forEach((t, i) => {
      expect(t.order).toBe(i * 10)
      expect(t.stage).toBe(0)
      expect(t.hidden).toBe(false)
      expect(t.custom).toBe(false)
      expect(t.deleted).toBe(false)
      expect(t.createdAt).toBe(at)
      expect(t.updatedAt).toBe(at)
    })
  })
})
