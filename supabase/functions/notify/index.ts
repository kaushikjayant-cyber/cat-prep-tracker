/**
 * notify: Supabase Edge Function (Deno), called every 15 minutes by pg_cron via pg_net (0003_cron.sql).
 * NEVER EXECUTED: written against the migrations by review only (verify in plan T33).
 *
 * Schema used (0001_init.sql / 0002_push.sql):
 *   settings, topics, stage_events, sessions, mocks, deadlines, plan_weeks:
 *     (owner_id, id | week_start for plan_weeks, data jsonb = the whole client record, updated_at,
 *     deleted, server_updated_at). The settings record is the row with id = 'settings'.
 *     Soft-deleted rows (deleted = true) are excluded.
 *   notification_prefs(owner_id pk, tz, quiet_start, quiet_end, nudge, weekly, deadline, behind):
 *     optional row; defaults below apply when there is none (or a column is null).
 *   push_subscriptions(owner_id, endpoint, p256dh, auth, ...), pk (owner_id, endpoint).
 *   notification_log(owner_id, type, key, local_date, sent_at) with the unique index
 *     (owner_id, type, local_date, key): inserting BEFORE sending gives at-most-once delivery
 *     (a unique violation means already sent or claimed by a concurrent run, so skip).
 * Secrets (supabase secrets set ...): SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 *   VAPID_SUBJECT. SUPABASE_URL is provided by the platform (custom secrets cannot start with
 *   SUPABASE_). Nothing secret or message text is ever logged.
 *
 * IMPORTS FROM src/domain: those files use extensionless relative imports (e.g. './dates'),
 * which plain Deno rejects. deno.json enables the unstable "sloppy-imports" flag. UNVERIFIED:
 * whether Supabase's `functions deploy` bundler honours that flag. If deploy fails with
 * "Module not found ... './dates'", bundle locally first, e.g.
 *   npx esbuild supabase/functions/notify/index.ts --bundle --format=esm --platform=neutral \
 *     --external:npm:* --outfile=...  (see supabase/README.md, section 5)
 * Do not edit src/domain to add extensions.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import {
  decideNotifications,
  localParts,
  type NotificationPrefs,
} from '../../../src/domain/notifications.ts'
import { deriveForNotify, type UserData } from './derive-lite.ts'

interface SubRow {
  owner_id: string
  endpoint: string
  p256dh: string
  auth: string
}
interface PrefsRow {
  tz: string | null
  quiet_start: string | null
  quiet_end: string | null
  nudge: boolean | null
  weekly: boolean | null
  deadline: boolean | null
  behind: boolean | null
}

const env = (k: string): string => Deno.env.get(k) ?? ''

async function rows<T>(db: SupabaseClient, table: string, owner: string): Promise<T[]> {
  const { data, error } = await db
    .from(table)
    .select('data')
    .eq('owner_id', owner)
    .eq('deleted', false)
  if (error) throw new Error(`load ${table} failed`)
  return (data as { data: T }[]).map((r) => r.data)
}

async function processUser(
  db: SupabaseClient,
  owner: string,
  subs: SubRow[],
  nowIso: string,
): Promise<{ sent: number; removed: number }> {
  const { data: srow, error } = await db
    .from('settings')
    .select('data')
    .eq('owner_id', owner)
    .eq('id', 'settings')
    .eq('deleted', false)
    .maybeSingle()
  if (error || !srow) return { sent: 0, removed: 0 }
  const settings = (srow as { data: UserData['settings'] }).data
  const { data: prow, error: prefsErr } = await db
    .from('notification_prefs')
    .select('tz,quiet_start,quiet_end,nudge,weekly,deadline,behind')
    .eq('owner_id', owner)
    .maybeSingle()
  if (prefsErr) throw new Error('load notification_prefs failed')
  const p = (prow ?? {}) as Partial<PrefsRow>
  const tz = p.tz ?? 'Asia/Kolkata'
  const local = localParts(nowIso, tz)

  const [topics, sessions, stageEvents, mocks, deadlines, planWeeks, logRes] = await Promise.all([
    rows<UserData['topics'][number]>(db, 'topics', owner),
    rows<UserData['sessions'][number]>(db, 'sessions', owner),
    rows<UserData['stageEvents'][number]>(db, 'stage_events', owner),
    rows<UserData['mocks'][number]>(db, 'mocks', owner),
    rows<UserData['deadlines'][number]>(db, 'deadlines', owner),
    rows<UserData['planWeeks'][number]>(db, 'plan_weeks', owner),
    db
      .from('notification_log')
      .select('type,key')
      .eq('owner_id', owner)
      .eq('local_date', local.date),
  ])
  const log = (logRes.data ?? []) as { type: string; key: string }[]

  const prefs: NotificationPrefs = {
    nudge: p.nudge ?? true,
    weekly: p.weekly ?? true,
    deadline: p.deadline ?? true,
    behind: p.behind ?? true,
    quietStart: p.quiet_start ?? '22:30',
    quietEnd: p.quiet_end ?? '07:30',
  }
  const derived = deriveForNotify(
    { settings, topics, sessions, stageEvents, mocks, deadlines, planWeeks },
    local.date,
  )
  const decisions = decideNotifications({
    nowIso,
    tz,
    prefs,
    ...derived,
    sentToday: log,
    pushesSentToday: log.length,
  })

  let sent = 0
  let removed = 0
  for (const d of decisions) {
    // Claim the slot first: the unique index rejects a concurrent or repeated run (at-most-once).
    const { error: claimErr } = await db
      .from('notification_log')
      .insert({ owner_id: owner, type: d.type, key: d.key, local_date: local.date })
    if (claimErr) continue
    const payload = JSON.stringify({ title: d.title, body: d.body, type: d.type, url: '/' })
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        )
        sent += 1
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) {
          await db
            .from('push_subscriptions')
            .delete()
            .eq('owner_id', owner)
            .eq('endpoint', sub.endpoint)
          removed += 1
        } else {
          console.error('push failed', d.type, code ?? 'unknown')
        }
      }
    }
  }
  return { sent, removed }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const serviceKey = env('SERVICE_ROLE_KEY')
  const auth = req.headers.get('Authorization') ?? ''
  if (!serviceKey || auth !== `Bearer ${serviceKey}`) {
    return new Response('unauthorized', { status: 401 })
  }

  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))
  const db = createClient(env('SUPABASE_URL'), serviceKey, { auth: { persistSession: false } })

  const { data, error } = await db
    .from('push_subscriptions')
    .select('owner_id,endpoint,p256dh,auth')
  if (error) return new Response('load failed', { status: 500 })
  const byOwner = new Map<string, SubRow[]>()
  for (const r of data as SubRow[]) byOwner.set(r.owner_id, [...(byOwner.get(r.owner_id) ?? []), r])

  const nowIso = new Date().toISOString()
  let sent = 0
  let removed = 0
  let failedUsers = 0
  for (const [owner, subs] of byOwner) {
    try {
      const r = await processUser(db, owner, subs, nowIso)
      sent += r.sent
      removed += r.removed
    } catch {
      failedUsers += 1
      console.error('user processing failed')
    }
  }
  return Response.json({ users: byOwner.size, sent, removed, failedUsers })
})
