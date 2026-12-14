/** Default syllabus (spec Appendix A), in syllabus order. */
import { baseRecord } from './ids'
import type { IsoTime, Section, Topic } from './types'

export interface SeedTopic {
  section: Section
  group: string
  name: string
  estimateHours: number
  packed: boolean
}

const GROUPS: ReadonlyArray<{
  section: Section
  group: string
  estimate: number
  names: string[]
}> = [
  {
    section: 'QA',
    group: 'Arithmetic',
    estimate: 4,
    names: [
      'Percentages',
      'Profit & Loss',
      'SI & CI',
      'Ratio & Proportion',
      'Mixtures & Alligations',
      'Averages',
      'Time & Work',
      'Time Speed Distance',
    ],
  },
  {
    section: 'QA',
    group: 'Algebra',
    estimate: 4,
    names: [
      'Linear equations',
      'Quadratic equations',
      'Inequalities',
      'Functions & graphs',
      'Logarithms',
      'Progressions',
      'Surds & indices',
    ],
  },
  {
    section: 'QA',
    group: 'Number System',
    estimate: 4,
    names: ['Divisibility', 'HCF & LCM', 'Remainders', 'Factors', 'Base systems', 'Unit digits'],
  },
  {
    section: 'QA',
    group: 'Geometry & Mensuration',
    estimate: 4,
    names: [
      'Lines & angles',
      'Triangles',
      'Circles',
      'Polygons',
      'Coordinate geometry',
      'Mensuration',
    ],
  },
  {
    section: 'QA',
    group: 'Modern Math',
    estimate: 4,
    names: ['Permutations & Combinations', 'Probability', 'Set theory', 'Sequences & series'],
  },
  {
    section: 'DILR',
    group: 'Data Interpretation',
    estimate: 6,
    names: ['Tables', 'Bar/line/pie charts', 'Caselets', 'Mixed graphs'],
  },
  {
    section: 'DILR',
    group: 'Logical Reasoning',
    estimate: 6,
    names: [
      'Linear & circular arrangements',
      'Grouping & selection',
      'Games & tournaments',
      'Venn diagrams',
      'Scheduling',
      'Networks & routes',
      'Puzzles',
      'Cubes',
    ],
  },
  {
    section: 'VARC',
    group: 'Reading',
    estimate: 4,
    names: ['Reading Comprehension', 'Reading speed'],
  },
  {
    section: 'VARC',
    group: 'Verbal Ability',
    estimate: 4,
    names: ['Para jumbles', 'Para summary', 'Odd sentence out', 'Sentence placement'],
  },
]

/** Daily habit: tracked but never packed into plan weeks. */
const UNPACKED = 'Reading Comprehension'

export const SYLLABUS_SEED: ReadonlyArray<SeedTopic> = GROUPS.flatMap((g) =>
  g.names.map((name) => {
    const packed = name !== UNPACKED
    return {
      section: g.section,
      group: g.group,
      name,
      estimateHours: packed ? g.estimate : 0,
      packed,
    }
  }),
)

/** Fresh Topic records for the seed: stage 0, visible, order = index * 10. */
export function seedTopics(at?: IsoTime): Topic[] {
  return SYLLABUS_SEED.map((t, i) => ({
    ...baseRecord(undefined, at),
    ...t,
    stage: 0,
    hidden: false,
    custom: false,
    order: i * 10,
  }))
}
