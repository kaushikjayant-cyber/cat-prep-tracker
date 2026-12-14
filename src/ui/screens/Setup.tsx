import { useState } from 'react'
import { useNavigate } from 'react-router'
import { planStore } from '../../data/plan-store'
import { useToday } from '../../data/hooks'
import { defaultSettingsInput } from '../../domain/validation'
import { Button, ScreenTitle } from '../components/ui'
import { SetupFields, toFormValues, useSetupForm } from './SetupFields'

export default function Setup() {
  const today = useToday()
  const navigate = useNavigate()
  const form = useSetupForm(toFormValues(defaultSettingsInput(today)), today)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    form.markSubmitted()
    if (!form.parsed.success) return
    setSaving(true)
    setError(null)
    try {
      await planStore.initialise(form.parsed.data, today)
      // App swaps to the main layout once settings exist; navigate after that.
      void navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save setup')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
      <ScreenTitle>Setup</ScreenTitle>
      <p className="text-sm text-slate-600">
        Tell us your exam date and weekly hours. We will build a week-by-week plan.
      </p>
      <SetupFields form={form} />
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={saving}>
        {saving ? 'Saving…' : 'Create my plan'}
      </Button>
    </form>
  )
}
