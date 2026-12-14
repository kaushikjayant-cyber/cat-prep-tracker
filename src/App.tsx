import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useSettings } from './data/hooks'
import { requestPersistentStorage } from './data/db'
import { planStore } from './data/plan-store'
import { toLocalDate } from './domain/dates'
import Layout from './ui/Layout'
import { LogSheetProvider } from './ui/log-sheet'
import { ToastProvider } from './ui/components/Toast'
import { Loading } from './ui/components/ui'
import Setup from './ui/screens/Setup'
import Today from './ui/screens/Today'
import Plan from './ui/screens/Plan'
import Syllabus from './ui/screens/Syllabus'
import Deadlines from './ui/screens/Deadlines'
import Settings from './ui/screens/Settings'
import More from './ui/screens/More'
import Account from './ui/screens/Account'
import { SyncProvider } from './sync/SyncProvider'
import { LeaderboardPublisher } from './leaderboard/LeaderboardPublisher'

// Chart-heavy screens load on demand to keep the first download small.
const Scoreboard = lazy(() => import('./ui/screens/Scoreboard'))
const Mocks = lazy(() => import('./ui/screens/Mocks'))
const Leaderboard = lazy(() => import('./ui/screens/Leaderboard'))

function Routed() {
  const settings = useSettings()

  // Spec B4: the first open on or after each Monday re-flows the plan.
  const ready = settings !== undefined && settings !== null
  useEffect(() => {
    if (!ready) return
    void requestPersistentStorage()
    void planStore.ensureReflow(toLocalDate())
  }, [ready])

  if (settings === undefined) return <Loading />
  if (settings === null) {
    return (
      <Routes>
        <Route
          path="/setup"
          element={
            <div className="mx-auto max-w-md p-4">
              <Setup />
            </div>
          }
        />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    )
  }
  return (
    <LogSheetProvider>
      <LeaderboardPublisher />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Today />} />
          <Route path="plan" element={<Plan />} />
          <Route path="syllabus" element={<Syllabus />} />
          <Route
            path="scoreboard"
            element={
              <Suspense fallback={<Loading />}>
                <Scoreboard />
              </Suspense>
            }
          />
          <Route
            path="mocks"
            element={
              <Suspense fallback={<Loading />}>
                <Mocks />
              </Suspense>
            }
          />
          <Route
            path="leaderboard"
            element={
              <Suspense fallback={<Loading />}>
                <Leaderboard />
              </Suspense>
            }
          />
          <Route path="deadlines" element={<Deadlines />} />
          <Route path="settings" element={<Settings />} />
          <Route path="account" element={<Account />} />
          <Route path="more" element={<More />} />
        </Route>
        <Route path="/setup" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </LogSheetProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SyncProvider>
          <Routed />
        </SyncProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
