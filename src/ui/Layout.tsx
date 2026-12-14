import { Outlet } from 'react-router'
import { BottomNav } from './components/BottomNav'
import { useLogSheet } from './log-sheet'

export default function Layout() {
  const log = useLogSheet()
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-32 pt-4">
      <main>
        <Outlet />
      </main>
      <button
        type="button"
        aria-label="Log a study session"
        onClick={() => log.open()}
        className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-3xl text-white shadow-lg hover:bg-indigo-700 sm:right-[calc(50%-14rem)]"
      >
        +
      </button>
      <BottomNav />
    </div>
  )
}
