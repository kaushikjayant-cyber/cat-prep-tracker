import type { PlanBucket } from '../domain/types'

/** One colour per exam section, used everywhere a section appears so it can be read at a glance. */
export const SECTION_STYLE: Record<
  PlanBucket,
  { dot: string; text: string; soft: string; hex: string }
> = {
  QA: { dot: 'bg-indigo-500', text: 'text-indigo-700', soft: 'bg-indigo-50', hex: '#cf5428' },
  DILR: { dot: 'bg-[#3d6384]', text: 'text-[#2f5170]', soft: 'bg-sky-50', hex: '#3d6384' },
  VARC: { dot: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50', hex: '#4b8765' },
  Revision: { dot: 'bg-slate-400', text: 'text-slate-600', soft: 'bg-slate-100', hex: '#a09882' },
}
