import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { db } from '../data/db'
import {
  createSyncEngine,
  startAutoSync,
  type AutoSync,
  type FirstSyncAnalysis,
  type FirstSyncChoice,
  type SyncEngine,
  type SyncStatus,
} from './sync'
import { createSupabaseRemote } from './remote'
import { getSupabase } from './supabase-client'

export interface SyncContextValue {
  configured: boolean
  /** The Supabase client (null when not configured). Used by the notification settings. */
  client: SupabaseClient | null
  /** Email of the signed-in account, or null. */
  session: string | null
  /** Auth user id of the signed-in account, or null. */
  userId: string | null
  /** True once the stored session has been checked. */
  ready: boolean
  /** Whether "Sync across my devices" is on for this device. */
  enabled: boolean
  status: SyncStatus
  firstSync: FirstSyncAnalysis | null
  /** Set while the first-sync comparison or choice is being applied. */
  busy: boolean
  /** Last error from sign-in, enabling or applying a choice. */
  error: string | null
  signInWithEmail(email: string): Promise<{ ok: boolean; error?: string }>
  signOut(): Promise<void>
  enable(): Promise<void>
  disable(): Promise<void>
  syncNow(): Promise<void>
  chooseFirstSync(choice: FirstSyncChoice): Promise<void>
  dismissFirstSync(): void
}

const IDLE: SyncStatus = { state: 'idle', pending: 0, lastSyncAt: null, error: null }

const NOT_CONFIGURED: SyncContextValue = {
  configured: false,
  client: null,
  session: null,
  userId: null,
  ready: true,
  enabled: false,
  status: IDLE,
  firstSync: null,
  busy: false,
  error: null,
  signInWithEmail: async () => ({ ok: false, error: 'Sync is not set up yet' }),
  signOut: async () => {},
  enable: async () => {},
  disable: async () => {},
  syncNow: async () => {},
  chooseFirstSync: async () => {},
  dismissFirstSync: () => {},
}

const Ctx = createContext<SyncContextValue>(NOT_CONFIGURED)
export const useSync = () => useContext(Ctx)

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

interface Props {
  children: ReactNode
  /** Tests inject a client; by default the env-configured one is used (null when unset). */
  client?: SupabaseClient | null
  createEngine?: (client: SupabaseClient) => SyncEngine
}

export function SyncProvider({ children, client: injected, createEngine }: Props) {
  const client = useMemo(() => (injected === undefined ? getSupabase() : injected), [injected])
  if (!client) return <Ctx.Provider value={NOT_CONFIGURED}>{children}</Ctx.Provider>
  return (
    <ConfiguredProvider client={client} createEngine={createEngine}>
      {children}
    </ConfiguredProvider>
  )
}

function ConfiguredProvider({
  client,
  createEngine,
  children,
}: {
  client: SupabaseClient
  createEngine?: (client: SupabaseClient) => SyncEngine
  children: ReactNode
}) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [status, setStatus] = useState<SyncStatus>(IDLE)
  const [firstSync, setFirstSync] = useState<FirstSyncAnalysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const engineRef = useRef<SyncEngine | null>(null)
  const autoRef = useRef<AutoSync | null>(null)
  const stopStatusRef = useRef<(() => void) | null>(null)

  const getEngine = useCallback(() => {
    engineRef.current ??= createEngine
      ? createEngine(client)
      : createSyncEngine({ db, remote: createSupabaseRemote(client) })
    return engineRef.current
  }, [client, createEngine])

  const stopAuto = useCallback(() => {
    stopStatusRef.current?.()
    stopStatusRef.current = null
    autoRef.current?.()
    autoRef.current = null
    setStatus(IDLE)
  }, [])

  const startAuto = useCallback(() => {
    if (autoRef.current) return
    const auto = startAutoSync(getEngine())
    autoRef.current = auto
    setStatus(auto.getStatus())
    stopStatusRef.current = auto.subscribe(setStatus)
  }, [getEngine])

  /** Compare this device with the account. 'ask' shows the dialog; nothing merges until a choice is made. */
  const beginFirstSync = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const engine = getEngine()
      const analysis = await engine.analyseFirstSync()
      if (analysis.scenario === 'ask') {
        setFirstSync(analysis)
        return
      }
      const choice: FirstSyncChoice =
        analysis.scenario === 'use-remote' ? 'use-remote' : 'upload-local'
      const r = await engine.applyFirstSyncChoice(choice)
      if (!r.ok) setError(r.error)
      setEnabled(true)
      startAuto()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }, [getEngine, startAuto])

  // Session tracking.
  useEffect(() => {
    let cancelled = false
    void client.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setSession(data.session)
      setReady(true)
    })
    const { data } = client.auth.onAuthStateChange((event, s) => {
      setSession(s)
      setReady(true)
      if (event === 'SIGNED_OUT') {
        stopAuto()
        setFirstSync(null)
      }
      if (event === 'SIGNED_IN' && s && !db.isSyncEnabled()) void beginFirstSync()
    })
    return () => {
      cancelled = true
      data.subscription.unsubscribe()
    }
  }, [client, beginFirstSync, stopAuto])

  // Resume automatic sync on open when this device already opted in.
  const signedIn = session !== null
  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    void db.meta.get('syncEnabled').then((row) => {
      if (cancelled || row?.value !== true) return
      setEnabled(true)
      startAuto()
    })
    return () => {
      cancelled = true
    }
  }, [signedIn, startAuto])

  useEffect(() => () => stopAuto(), [stopAuto])

  const value = useMemo<SyncContextValue>(
    () => ({
      configured: true,
      client,
      session: session?.user.email ?? null,
      userId: session?.user.id ?? null,
      ready,
      enabled,
      status,
      firstSync,
      busy,
      error,
      async signInWithEmail(email) {
        const { error: e } = await client.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: `${window.location.origin}/account` },
        })
        return e ? { ok: false, error: e.message } : { ok: true }
      },
      async signOut() {
        stopAuto()
        setEnabled(false)
        setFirstSync(null)
        await db.setSyncEnabled(false)
        await client.auth.signOut()
      },
      async enable() {
        await beginFirstSync()
      },
      async disable() {
        stopAuto()
        await db.setSyncEnabled(false)
        setEnabled(false)
        setFirstSync(null)
      },
      async syncNow() {
        await autoRef.current?.syncNow()
      },
      async chooseFirstSync(choice) {
        setBusy(true)
        setError(null)
        try {
          const r = await getEngine().applyFirstSyncChoice(choice)
          if (!r.ok) setError(r.error)
          setFirstSync(null)
          setEnabled(true)
          startAuto()
        } catch (e) {
          setError(errMsg(e))
        } finally {
          setBusy(false)
        }
      },
      dismissFirstSync() {
        setFirstSync(null)
      },
    }),
    [
      client,
      session,
      ready,
      enabled,
      status,
      firstSync,
      busy,
      error,
      stopAuto,
      startAuto,
      beginFirstSync,
      getEngine,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
