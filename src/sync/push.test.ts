import { afterEach, describe, expect, it, vi } from 'vitest'
import { disablePush, enablePush, isPushSupported, needsHomeScreenInstall } from './push'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari'

function setNav(props: Record<string, unknown>) {
  for (const [k, v] of Object.entries(props))
    Object.defineProperty(navigator, k, { value: v, configurable: true })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setNav({ userAgent: 'jsdom', standalone: undefined, serviceWorker: undefined })
  delete (window as unknown as Record<string, unknown>).PushManager
  delete (window as unknown as Record<string, unknown>).Notification
})

function mockSupabase() {
  const upsert = vi.fn().mockResolvedValue({ error: null })
  const eq = vi.fn().mockResolvedValue({ error: null })
  const del = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ upsert, delete: del }))
  return { client: { from } as never, upsert, eq, from }
}

describe('push support detection', () => {
  it('is unsupported without service worker / PushManager', () => {
    expect(isPushSupported()).toBe(false)
  })

  it('needs Home Screen install on iPhone Safari not standalone', () => {
    setNav({ userAgent: IPHONE, standalone: false })
    expect(needsHomeScreenInstall()).toBe(true)
    setNav({ standalone: true })
    expect(needsHomeScreenInstall()).toBe(false)
  })

  it('does not need install on desktop', () => {
    setNav({ userAgent: 'Mozilla/5.0 (Macintosh) Chrome' })
    expect(needsHomeScreenInstall()).toBe(false)
  })

  it('enablePush returns a reason instead of throwing when unsupported', async () => {
    const { client, upsert } = mockSupabase()
    const r = await enablePush(client)
    expect(r.ok).toBe(false)
    expect(r.reason).toBeTruthy()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('enablePush explains the Home Screen step on iPhone', async () => {
    setNav({ userAgent: IPHONE, standalone: false })
    const { client } = mockSupabase()
    const r = await enablePush(client)
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('Home Screen') })
  })
})

describe('push subscribe / unsubscribe', () => {
  function setupSupported(permission: string) {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BAAA')
    const unsubscribe = vi.fn().mockResolvedValue(true)
    const sub = {
      endpoint: 'https://push.example/abc',
      toJSON: () => ({ keys: { p256dh: 'P', auth: 'A' } }),
      unsubscribe,
    }
    const subscribe = vi.fn().mockResolvedValue(sub)
    const getSubscription = vi.fn().mockResolvedValue(null)
    setNav({
      userAgent: 'Mozilla/5.0 Chrome',
      serviceWorker: { ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) },
    })
    ;(window as unknown as Record<string, unknown>).PushManager = class {}
    ;(window as unknown as Record<string, unknown>).Notification = {
      requestPermission: vi.fn().mockResolvedValue(permission),
    }
    return { subscribe, getSubscription, unsubscribe, sub }
  }

  it('saves the subscription once with endpoint and keys', async () => {
    const { subscribe } = setupSupported('granted')
    const { client, upsert } = mockSupabase()
    const r = await enablePush(client)
    expect(r).toEqual({ ok: true })
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'https://push.example/abc', p256dh: 'P', auth: 'A' }),
      { onConflict: 'owner_id,endpoint' },
    )
  })

  it('does not subscribe when permission is denied', async () => {
    const { subscribe } = setupSupported('denied')
    const { client, upsert } = mockSupabase()
    const r = await enablePush(client)
    expect(r.ok).toBe(false)
    expect(subscribe).not.toHaveBeenCalled()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('disablePush unsubscribes and deletes the row', async () => {
    const s = setupSupported('granted')
    s.getSubscription.mockResolvedValue(s.sub)
    const { client, eq } = mockSupabase()
    expect(await disablePush(client)).toEqual({ ok: true })
    expect(s.unsubscribe).toHaveBeenCalled()
    expect(eq).toHaveBeenCalledWith('endpoint', 'https://push.example/abc')
  })
})
