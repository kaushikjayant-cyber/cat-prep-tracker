import type { SupabaseClient } from '@supabase/supabase-js'

export interface PushResult {
  ok: boolean
  reason?: string
}

export function isPushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** iPhone/iPad Safari only allows web push for apps added to the Home Screen (spec A47). */
export function needsHomeScreenInstall(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent ?? ''
  const ios = /iPhone|iPad|iPod/.test(ua)
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && !standalone
}

export function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

export async function enablePush(supabase: SupabaseClient): Promise<PushResult> {
  try {
    if (needsHomeScreenInstall())
      return { ok: false, reason: 'Add this app to your Home Screen first.' }
    if (!isPushSupported())
      return { ok: false, reason: 'This browser does not support notifications.' }
    const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
    if (!vapid) return { ok: false, reason: 'Notifications are not set up yet.' }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted')
      return {
        ok: false,
        reason: 'Notifications are blocked. Allow them in your browser settings.',
      }
    const reg = await navigator.serviceWorker.ready
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      }))
    const json = sub.toJSON()
    const p256dh = json.keys?.p256dh
    const auth = json.keys?.auth
    if (!p256dh || !auth)
      return { ok: false, reason: 'The browser returned an incomplete subscription.' }
    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(
        { endpoint: sub.endpoint, p256dh, auth, user_agent: navigator.userAgent },
        { onConflict: 'owner_id,endpoint' },
      )
    if (error) return { ok: false, reason: error.message }
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: msg(e) }
  }
}

export async function disablePush(supabase: SupabaseClient): Promise<PushResult> {
  try {
    if (!isPushSupported()) return { ok: true }
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return { ok: true }
    const endpoint = sub.endpoint
    await sub.unsubscribe()
    const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
    if (error) return { ok: false, reason: error.message }
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: msg(e) }
  }
}

/** True when this browser already holds a push subscription. */
export async function hasPushSubscription(): Promise<boolean> {
  try {
    if (!isPushSupported()) return false
    const reg = await navigator.serviceWorker.ready
    return (await reg.pushManager.getSubscription()) !== null
  } catch {
    return false
  }
}
