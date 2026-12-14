import { useMemo, useState } from 'react'
import { EllipsisVertical } from 'lucide-react'
import { useSessions, useToday, useTopics } from '../../data/hooks'
import { repo, RepoError } from '../../data/repo'
import { SECTIONS, STAGES } from '../../domain/types'
import type { Section, Stage, Topic } from '../../domain/types'
import { fieldErrors, isDuplicateTopicName, topicInputSchema } from '../../domain/validation'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Button, Card, Field, inputCls, Loading, ScreenTitle } from '../components/ui'

// Progress reads as a ramp from sand (not started) to deep green (mastered).
const STAGE_COLORS = [
  'bg-slate-300',
  'bg-[#cbd5a3]',
  'bg-[#9dbf86]',
  'bg-[#6aa078]',
  'bg-[#3f7d5c]',
  'bg-[#234f3a]',
]
const STAGE_PILL = [
  'bg-slate-100 text-slate-600 border-slate-200',
  'bg-[#eef1dc] text-[#56602f] border-[#d9e0b8]',
  'bg-[#e3eed9] text-[#3f6a2e] border-[#c6dbb4]',
  'bg-[#dcece1] text-[#2e6045] border-[#b9d6c4]',
  'bg-[#d2e8da] text-[#235238] border-[#a8cfb7]',
  'bg-[#234f3a] text-white border-[#234f3a]',
]

/** Average stage ÷ 5 over the given topics, as a whole percent. */
export function readiness(topics: Pick<Topic, 'stage'>[]): number {
  if (topics.length === 0) return 0
  const sum = topics.reduce((s, t) => s + t.stage, 0)
  return Math.round((sum / topics.length / 5) * 100)
}

function errMsg(e: unknown): string {
  return e instanceof RepoError ? e.message : 'Something went wrong. Try again.'
}

function StageSelect({ topic, onChange }: { topic: Topic; onChange: (stage: Stage) => void }) {
  return (
    <select
      aria-label={`Stage for ${topic.name}`}
      value={topic.stage}
      onChange={(e) => onChange(Number(e.target.value) as Stage)}
      className={`min-h-10 cursor-pointer rounded-full border px-3 text-sm font-semibold ${STAGE_PILL[topic.stage]}`}
    >
      {STAGES.map((label, i) => (
        <option key={label} value={i}>
          {label}
        </option>
      ))}
    </select>
  )
}

function DistributionBar({ topics }: { topics: Topic[] }) {
  const counts = STAGES.map((_, i) => topics.filter((t) => t.stage === i).length)
  const total = topics.length || 1
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>
        {counts.map((c, i) =>
          c > 0 ? (
            <div
              key={STAGES[i]}
              className={STAGE_COLORS[i]}
              style={{ width: `${(c / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <ul
        className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600"
        aria-label="Stage counts"
      >
        {STAGES.map((label, i) => (
          <li key={label} className="flex items-center gap-1">
            <span
              aria-hidden
              className={`inline-block h-2.5 w-2.5 rounded-sm ${STAGE_COLORS[i]}`}
            />
            {label}: {counts[i]}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TopicForm({
  initial,
  groups,
  allTopics,
  excludeId,
  sectionLocked,
  submitLabel,
  onSubmit,
}: {
  initial: { section: Section; group: string; name: string; estimate: string }
  groups: string[]
  allTopics: Topic[]
  excludeId?: string
  sectionLocked?: boolean
  submitLabel: string
  onSubmit: (v: {
    section: Section
    group: string
    name: string
    estimateHours: number
  }) => Promise<void>
}) {
  const [section, setSection] = useState<Section>(initial.section)
  const [group, setGroup] = useState(initial.group)
  const [name, setName] = useState(initial.name)
  const [estimate, setEstimate] = useState(initial.estimate)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const listId = `groups-${excludeId ?? 'new'}`

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = topicInputSchema.safeParse({
      section,
      group,
      name,
      estimateHours: estimate.trim() === '' ? NaN : Number(estimate),
    })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    if (isDuplicateTopicName(allTopics, parsed.data.section, parsed.data.name, excludeId)) {
      setErrors({ name: `A topic with this name already exists in ${parsed.data.section}` })
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await onSubmit(parsed.data)
    } catch (err) {
      setErrors({ _form: errMsg(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Field label="Section" error={errors.section}>
        <select
          className={inputCls}
          value={section}
          disabled={sectionLocked}
          onChange={(e) => setSection(e.target.value as Section)}
        >
          {SECTIONS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <Field label="Group" error={errors.group}>
        <input
          className={inputCls}
          list={listId}
          value={group}
          aria-invalid={!!errors.group}
          onChange={(e) => setGroup(e.target.value)}
        />
      </Field>
      <datalist id={listId}>
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <Field label="Name" error={errors.name}>
        <input
          className={inputCls}
          value={name}
          aria-invalid={!!errors.name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Estimate (hours)" error={errors.estimateHours}>
        <input
          className={inputCls}
          type="number"
          inputMode="decimal"
          step="0.5"
          value={estimate}
          aria-invalid={!!errors.estimateHours}
          onChange={(e) => setEstimate(e.target.value)}
        />
      </Field>
      {errors._form && (
        <p role="alert" className="text-sm text-red-600">
          {errors._form}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}

function EditSheet({
  topic,
  allTopics,
  hasSessions,
  onClose,
}: {
  topic: Topic
  allTopics: Topic[]
  hasSessions: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const groups = [
    ...new Set(allTopics.filter((t) => t.section === topic.section).map((t) => t.group)),
  ]
  const canDelete = topic.custom && !hasSessions

  async function run(fn: () => Promise<void>) {
    setError('')
    try {
      await fn()
      onClose()
    } catch (e) {
      setError(errMsg(e))
    }
  }

  return (
    <Sheet open title={`Edit ${topic.name}`} onClose={onClose}>
      <TopicForm
        initial={{
          section: topic.section,
          group: topic.group,
          name: topic.name,
          estimate: String(topic.estimateHours),
        }}
        groups={groups}
        allTopics={allTopics}
        excludeId={topic.id}
        sectionLocked
        submitLabel="Save changes"
        onSubmit={async (v) => {
          await repo.updateTopic(topic.id, {
            name: v.name,
            group: v.group,
            estimateHours: v.estimateHours,
          })
          onClose()
        }}
      />
      <div className="mt-4 space-y-2 border-t border-slate-200 pt-4">
        <Button
          variant="secondary"
          className="w-full"
          onClick={() =>
            run(async () => {
              await repo.updateTopic(topic.id, { hidden: !topic.hidden })
              toast.show(topic.hidden ? `${topic.name} unhidden` : `${topic.name} hidden`)
            })
          }
        >
          {topic.hidden ? 'Unhide' : 'Hide'}
        </Button>
        {!canDelete && topic.custom && (
          <p className="text-sm text-slate-500">Has sessions, so it can only be hidden</p>
        )}
        {!canDelete && !topic.custom && (
          <p className="text-sm text-slate-500">Built-in topics can only be hidden</p>
        )}
        {canDelete &&
          (confirming ? (
            <div className="space-y-2">
              <p className="text-sm">Delete “{topic.name}” permanently?</p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  className="flex-1"
                  onClick={() => run(() => repo.deleteTopic(topic.id))}
                >
                  Confirm delete
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="danger" className="w-full" onClick={() => setConfirming(true)}>
              Delete
            </Button>
          ))}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}

function TopicRow({
  topic,
  onStage,
  onEdit,
  onUnhide,
}: {
  topic: Topic
  onStage: (t: Topic, s: Stage) => void
  onEdit: (t: Topic) => void
  onUnhide?: (t: Topic) => void
}) {
  return (
    <li className="flex items-center gap-2 border-t border-slate-100 py-2.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-medium leading-snug">{topic.name}</div>
        <div className="text-xs text-slate-500">{topic.estimateHours}h to practise</div>
      </div>
      <StageSelect topic={topic} onChange={(s) => onStage(topic, s)} />
      {onUnhide && (
        <Button variant="ghost" onClick={() => onUnhide(topic)}>
          Unhide
        </Button>
      )}
      <button
        type="button"
        aria-label={`Edit ${topic.name}`}
        onClick={() => onEdit(topic)}
        className="flex min-h-10 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <EllipsisVertical size={18} aria-hidden />
      </button>
    </li>
  )
}

export default function Syllabus() {
  const topics = useTopics()
  const sessions = useSessions()
  const today = useToday()
  const toast = useToast()
  const [section, setSection] = useState<Section>('QA')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const sessionTopicIds = useMemo(
    () => new Set((sessions ?? []).map((s) => s.topicId).filter((x): x is string => !!x)),
    [sessions],
  )

  if (!topics || !sessions) return <Loading />

  const visible = topics.filter((t) => !t.hidden)
  const inSection = visible.filter((t) => t.section === section)
  const hidden = topics.filter((t) => t.hidden && t.section === section)
  const groups: [string, Topic[]][] = []
  for (const t of inSection) {
    const g = groups.find(([name]) => name === t.group)
    if (g) g[1].push(t)
    else groups.push([t.group, [t]])
  }
  const editing = topics.find((t) => t.id === editingId) ?? null

  async function changeStage(t: Topic, stage: Stage) {
    const from = STAGES[t.stage]
    try {
      await repo.setStage(t.id, stage, today)
      toast.show(`${t.name}: ${from} → ${STAGES[stage]}`)
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  async function unhide(t: Topic) {
    try {
      await repo.updateTopic(t.id, { hidden: false })
      toast.show(`${t.name} unhidden`)
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  return (
    <div className="space-y-3">
      <ScreenTitle>Syllabus</ScreenTitle>
      <p className="text-sm text-slate-600">
        Overall readiness <strong>{readiness(visible)}%</strong>
      </p>

      <div role="tablist" aria-label="Sections" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {SECTIONS.slice()
          .sort((a, b) => ['QA', 'DILR', 'VARC'].indexOf(a) - ['QA', 'DILR', 'VARC'].indexOf(b))
          .map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={section === s}
              onClick={() => setSection(s)}
              className={`min-h-11 flex-1 rounded-xl text-sm font-semibold ${section === s ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
            >
              {s}
            </button>
          ))}
      </div>

      <Card>
        <p className="mb-2 text-base font-semibold">Readiness {readiness(inSection)}%</p>
        <DistributionBar topics={inSection} />
      </Card>

      <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
        Add topic
      </Button>

      {groups.map(([name, list]) => (
        <details key={name} open className="rounded-2xl border border-slate-200 bg-white px-4">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold">
            <span>{name}</span>
            <span className="text-xs font-normal text-slate-500">
              {list.filter((t) => t.stage >= 2).length}/{list.length} at Practised or beyond
            </span>
          </summary>
          <ul className="pb-2">
            {list.map((t) => (
              <TopicRow
                key={t.id}
                topic={t}
                onStage={changeStage}
                onEdit={(x) => setEditingId(x.id)}
              />
            ))}
          </ul>
        </details>
      ))}

      {hidden.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
            Hidden topics ({hidden.length})
          </summary>
          <ul className="pb-2">
            {hidden.map((t) => (
              <TopicRow
                key={t.id}
                topic={t}
                onStage={changeStage}
                onEdit={(x) => setEditingId(x.id)}
                onUnhide={unhide}
              />
            ))}
          </ul>
        </details>
      )}

      {editing && (
        <EditSheet
          key={editing.id}
          topic={editing}
          allTopics={topics}
          hasSessions={sessionTopicIds.has(editing.id)}
          onClose={() => setEditingId(null)}
        />
      )}

      <Sheet open={adding} title="Add topic" onClose={() => setAdding(false)}>
        {adding && (
          <TopicForm
            key={section}
            initial={{ section, group: '', name: '', estimate: '4' }}
            groups={[...new Set(topics.filter((t) => t.section === section).map((t) => t.group))]}
            allTopics={topics}
            submitLabel="Save topic"
            onSubmit={async (v) => {
              await repo.addCustomTopic(v)
              setSection(v.section)
              setAdding(false)
            }}
          />
        )}
      </Sheet>
    </div>
  )
}
