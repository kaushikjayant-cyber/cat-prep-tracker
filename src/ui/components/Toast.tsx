import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

interface ToastState {
  message: string
  actionLabel?: string
  onAction?: () => void
}
interface ToastApi {
  show: (message: string, opts?: { actionLabel: string; onAction: () => void; ms?: number }) => void
}

const Ctx = createContext<ToastApi>({ show: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback<ToastApi['show']>((message, opts) => {
    window.clearTimeout(timer.current)
    setToast({ message, actionLabel: opts?.actionLabel, onAction: opts?.onAction })
    timer.current = window.setTimeout(() => setToast(null), opts?.ms ?? 5000)
  }, [])
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-50 mx-auto flex w-[calc(100%-2rem)] max-w-md items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <span>{toast.message}</span>
          {toast.actionLabel && (
            <button
              type="button"
              className="ml-4 font-semibold text-indigo-300"
              onClick={() => {
                toast.onAction?.()
                setToast(null)
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </Ctx.Provider>
  )
}
