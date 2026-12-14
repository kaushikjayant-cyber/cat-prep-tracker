# ADR 0001: Supabase backend and Web Push for Phase 2

Date: 2026-12-14 · Status: proposed (accept when Phase 2 starts) · Plan task: T26

## Context

Phase 1 is a local-first PWA: all data lives in IndexedDB on one device. Phase 2 must add (spec B14, B15):

1. the same data on phone and laptop, automatically,
2. motivational push notifications that depend on live numbers (streak, pace to date, deadlines) and arrive when the app is closed.

Constraints: one user, no budget, no server to maintain, data must stay private to the owner (spec C6), and the Phase 1 data model must not change (spec C8).

## Decision

- **Backend:** Supabase free tier. Postgres tables mirror the Dexie stores. Auth is email magic link for one account. Row Level Security restricts every row to `owner_id = auth.uid()`; there is no delete policy (soft delete only).
- **Sync:** local-first. Dexie stays the source the UI reads. Writes go to an `outbox` and are upserted in batches; pulls fetch rows with `server_updated_at > cursor`. Conflicts resolve per record, latest client `updated_at` wins.
- **Push:** Web Push with VAPID. The service worker handles `push` and `notificationclick`. A `pg_cron` job every 15 minutes calls an Edge Function (`notify`) that reuses the pure functions in `src/domain` (score, streak, deadlines) to decide which messages are due, enforces the 2-per-day cap and quiet hours through `notification_log`, and sends with `web-push`.
- **Fixed reminders** (study slots, deadlines) stay in the `.ics` calendar export, so they work even if push fails.

## Alternatives considered

| Option | Why not |
|---|---|
| Firebase (Firestore + FCM) | Equivalent features, but a document store makes the weekly aggregate logic and the shared pure-TypeScript domain code harder to reuse server-side, and RLS is simpler to verify than Firestore rules. |
| Own small server (Node + SQLite) | Needs hosting, backups and TLS that I would have to maintain forever for one user. |
| iCloud / Google Drive file sync of the JSON backup | No push, no conflict handling, and not available the same way on both devices. |
| Stay local-only | Fails the phone + laptop requirement and dynamic notifications. |

## Consequences

- **Good:** one source of truth across devices; push messages can say exactly "45 min keeps your 12-day streak"; the domain code is shared between app and server so numbers always agree; the data stays portable (plain Postgres plus the JSON export).
- **Costs and risks:**
  - iPhone push works only after the app is added to the Home Screen (iOS 16.4+). The app explains this (A47).
  - Free-tier projects pause after about a week of inactivity. Daily use and the cron job should prevent it; verify in T33.
  - The domain code must stay free of non-standard imports so it bundles for Deno (enforced by the ESLint layering rule).
  - The anon key is public by design; safety rests entirely on RLS, so the IDOR-negative test (A39) is a release blocker.
  - The `notify` function holds the service-role key and the VAPID private key as secrets; neither is ever committed.
- **Reversibility:** two-way. Turning "Sync with account" off returns to local-only. Migrations ship with `down` scripts. The JSON export remains the exit door.
- **Stale-write guard:** a before-update trigger (`a_ignore_stale_write`) silently skips an UPDATE whose client `updated_at` is older than the stored row, so last-write-wins also holds server-side.
- **Review amendment applied:** pull cursor uses a server-set `server_updated_at` (trigger), not the client clock.

## Open items before accepting

1. Confirm the Supabase free-tier pause behaviour and `pg_cron` / `pg_net` availability on the current plan.
2. Confirm hosting origin (Netlify URL) for the push subscription and for the magic-link redirect.
3. Create the Supabase project and VAPID keys (account sign-in is done by the owner, not automated).
