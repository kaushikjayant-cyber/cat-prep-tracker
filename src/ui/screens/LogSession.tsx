import { Sheet } from '../components/Sheet'

export function LogSessionSheet({
  editId,
  onClose,
}: {
  editId: string | null
  onClose: () => void
}) {
  return (
    <Sheet open title={editId ? 'Edit session' : 'Log session'} onClose={onClose}>
      <p>Log session form</p>
    </Sheet>
  )
}
