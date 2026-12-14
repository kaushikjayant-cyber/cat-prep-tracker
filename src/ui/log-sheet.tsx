import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { LogSessionSheet } from './screens/LogSession'

interface LogSheetApi {
  /** Open the log sheet for a new session, or to edit the session with this id. */
  open: (editId?: string) => void
}
const Ctx = createContext<LogSheetApi>({ open: () => {} })
export const useLogSheet = () => useContext(Ctx)

export function LogSheetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ editId: string | null } | null>(null)
  const open = useCallback((editId?: string) => setState({ editId: editId ?? null }), [])
  const api = useMemo(() => ({ open }), [open])
  return (
    <Ctx.Provider value={api}>
      {children}
      {state && <LogSessionSheet editId={state.editId} onClose={() => setState(null)} />}
    </Ctx.Provider>
  )
}
