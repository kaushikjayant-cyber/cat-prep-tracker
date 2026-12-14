import { Outlet, useLocation } from 'react-router'
import { BottomNav } from './components/BottomNav'
import { Plus } from 'lucide-react'
import { useLogSheet } from './log-sheet'

export default function Layout() {
  const log = useLogSheet()
  // Today has its own prominent "Log a session" button, so the floating one would just duplicate it.
  const showFab = useLocation().pathname !== '/'
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-32 pt-4">
      <main>
        <Outlet />
      </main>
      {showFab && (
        <button
          type="button"
          aria-label="Log a study session"
          onClick={() => log.open()}
          className="fixed bottom-20 right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-indigo-600 pl-4 pr-5 text-base font-semibold text-white shadow-lg shadow-indigo-900/25 transition-transform active:scale-95 hover:bg-indigo-700 sm:right-[calc(50%-14rem)]"
        >
          <Plus size={22} strokeWidth={2.6} aria-hidden />
          Log
        </button>
      )}
      <BottomNav />
    </div>
  )
}
