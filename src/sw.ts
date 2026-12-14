/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

// The DOM and WebWorker libs are both loaded project-wide, so `self` is cast rather than redeclared.
const sw = self as unknown as ServiceWorkerGlobalScope

// The build tool looks for the literal `self.__WB_MANIFEST` to inject the precache list.
declare global {
  interface Window {
    __WB_MANIFEST: Array<string | { url: string; revision: string | null }>
  }
}

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
// App shell must load offline for any in-app URL.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

void sw.skipWaiting()
clientsClaim()

interface PushPayload {
  title?: string
  body?: string
  type?: string
  url?: string
}

sw.addEventListener('push', (event) => {
  let data: PushPayload
  try {
    data = (event.data?.json() ?? {}) as PushPayload
  } catch {
    data = { body: event.data?.text() }
  }
  event.waitUntil(
    sw.registration.showNotification(data.title ?? 'CAT Tracker', {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.type,
      data: { url: data.url ?? '/' },
    }),
  )
})

sw.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? '/'
  event.waitUntil(
    (async () => {
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows[0]
      if (existing) {
        await existing.focus()
        if ('navigate' in existing) await existing.navigate(url).catch(() => undefined)
        return
      }
      await sw.clients.openWindow(url)
    })(),
  )
})
