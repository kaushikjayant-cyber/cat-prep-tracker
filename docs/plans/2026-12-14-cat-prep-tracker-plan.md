# Plan: CAT prep tracker

Date: 2026-12-14 · Next: `/bstack:implement docs/plans/2026-12-14-cat-prep-tracker-plan.md`

> R.I.C.E. protocol: not available in this repo (`bin/bstack-rice` absent). Planning continues without the block; run `/bstack:rice-init` later if wanted.

## Input

- Spec (authoritative): [docs/specs/2026-12-14-cat-prep-tracker-spec.md](../specs/2026-12-14-cat-prep-tracker-spec.md). Behaviors B1 to B15 and acceptance criteria A1 to A48 are referenced by ID below.
- Brainstorm: [docs/brainstorms/2026-12-14-cat-prep-tracker-brainstorm.md](../brainstorms/2026-12-14-cat-prep-tracker-brainstorm.md).
- Scope decision D2: plan both phases; **Phase 2 is gated** until Phase 1 has been in daily use for at least 7 days.

## Rollback Path

- **Phase 1 app:** static site on Netlify. Rollback = "Publish deploy" on the previous build in Netlify (instant). No server state.
- **Local data:** IndexedDB schema changes are additive only (new tables/indexes, never removing fields), so an older build can still read data written by a newer one. Before any deploy that bumps the Dexie version, export a backup (B13). Worst case: restore that backup.
- **Phase 2:** sync and push sit behind a Settings toggle ("Sync with account"), off by default until tested. Rollback = toggle off (the app keeps working purely locally) and redeploy the previous build. Postgres migrations each ship with a `down` script. Deleting the Supabase project never touches local data.

## Scope Decisions

- **Existing coverage:** none. The repo holds only `docs/`. No `TODOS.md`, no `.claude/rules`, no solutions index.
- **Minimum viable scope (Milestones A to D):** Phase 1 only: on-device data, plan, re-flow, logging, score, streak, deadlines, ICS, backup. This alone satisfies spec items B1 to B13.
- **Complexity trigger:** fired (about 45 files, several engines). Justified and confirmed by the user in D2. Complexity is contained by keeping every rule (plan, re-flow, score, streak, deadlines, banners, ICS, backup) as **pure functions in `src/domain/`** with no React or storage imports. UI and storage are thin.
- **Framework patterns used instead of custom code:** Dexie `useLiveQuery` for reactive reads (no custom store), `vite-plugin-pwa` for manifest + service worker, zod for all input validation and backup parsing, date-fns for date math, Recharts for the weekly chart, Supabase Auth + RLS + pg_cron in Phase 2.
- **New artifact types:** Phase 2 adds a push channel (Web Push) and a scheduled job. Consumer = the service worker's `push` handler (T31); producer = `notify` edge function (T32). Both are planned.

### Stack (versions current as of today)

| Concern | Choice |
|---|---|
| Build | Vite 8, TypeScript 5 (strict), Node 24 |
| UI | React 19, react-router 7, Tailwind CSS 4 |
| Storage | Dexie 4 + dexie-react-hooks 4 (IndexedDB) |
| Validation | zod 4 |
| Dates | date-fns 4 (local dates stored as `YYYY-MM-DD` strings) |
| Charts | Recharts 3 |
| PWA | vite-plugin-pwa 2 (`generateSW` in Phase 1, `injectManifest` in Phase 2 for push) |
| Tests | Vitest 5 + @testing-library/react + fake-indexeddb; Playwright 1.66 for E2E |
| Hosting | Netlify (HTTPS, SPA redirect) |
| Phase 2 | Supabase (Postgres, Auth magic link, Edge Functions, pg_cron), `web-push` VAPID |

## Affected Apps / Libs

Greenfield single app, `cat-tracker` (repo root). No monorepo, no DDD boundary crossings, no `api-interfaces`.

Internal layering rule (enforced by an ESLint `no-restricted-imports` rule in T1):

```
src/ui  ──►  src/data  ──►  src/domain
  │                            ▲
  └────────────────────────────┘   (ui may import domain types/functions)
src/domain imports nothing from src/data or src/ui, and nothing from React/Dexie.
src/sync (Phase 2) ──► src/data, src/domain
```

- **Blast radius:** one user (me). Worst failure = wrong score/streak (demotivating) or lost local data. Both covered in Risks.
- **Reversibility:** all two-way, except the **data model** in `src/domain/types.ts` + Dexie v1 schema, which is mirrored to Postgres in Phase 2. Treat T2 and T5 as one-way-ish: review against spec C8 before building on them. **Sign-off: the user approves T2/T5 output before Milestone B starts.**
- **Two-week smell test:** no shortcuts planned. The one tempting shortcut (computing scores inside React components) is ruled out by the layering rule.
- **Ownership in production:** the user (sole owner and on-call).

## Architecture Diagram

### Phase 1

```
 ┌───────────────────────── Browser / installed PWA ─────────────────────────┐
 │                                                                           │
 │  UI screens (React)                                                       │
 │   Setup · Today · Plan · Syllabus · Log sheet · Scoreboard · Mocks ·      │
 │   Deadlines · Settings                                                    │
 │        │  user actions                     ▲ live queries (useLiveQuery)  │
 │        ▼                                   │                              │
 │  src/data/repo.ts ── validate (zod) ──► Dexie (IndexedDB)                 │
 │        │      ▲                         settings, topics, stageEvents,    │
 │        │      │                         sessions, mocks, deadlines,       │
 │        │      │                         planWeeks, meta                   │
 │        ▼      │                                                           │
 │  src/domain (pure):  generatePlan · reflow · weekScore/compareWeeks ·     │
 │                      computeStreak · deadlineStatus · personalBests ·     │
 │                      pickBanners · buildIcs · parseBackup                 │
 │                                                                           │
 │  App open ─► if meta.lastReflowWeek < this Monday ─► reflow ─► planWeeks  │
 │  Service worker: precache app shell ─► offline                            │
 └───────────────┬───────────────────────────────────┬───────────────────────┘
                 │ download                          │ download / upload
                 ▼                                   ▼
        cat-plan.ics ─► phone calendar      cat-backup-YYYY-MM-DD.json
        (alerts at slot time, deadlines)    (restore replaces local data)

 Failure paths: invalid input ─► inline error, no write.
                corrupt/newer backup ─► rejected, no change.
                storage cleared ─► empty DB detected + localStorage flag ─► "Restore backup?" prompt.
```

### Phase 2 (additions)

```
 PWA ──(local write)──► Dexie ──► outbox table
  │                                  │ debounce 2s / on open / on reconnect
  │                                  ▼
  │                        src/sync/sync.ts ──upsert──► Supabase Postgres (RLS: owner_id = auth.uid())
  │                                  ◄──pull rows where updated_at > cursor──┘
  │                                  │ conflict: later updated_at wins
  │                                  ▼ failure: keep in outbox, show "Not synced"
  │
  ├─ subscribe (VAPID public key) ─► push_subscriptions table
  │
  │      pg_cron every 15 min ──► Edge Function `notify`
  │                                 ├─ for each user: local time from settings.tz
  │                                 ├─ compute nudge / weekly report / deadline / behind-pace
  │                                 │  (same src/domain functions, bundled)
  │                                 ├─ enforce cap 2/day + quiet hours via notification_log
  │                                 └─ web-push ─► browser push service ─► SW `push` ─► notification
  │                                     failure 404/410 ─► delete subscription
```

## Tasks

Legend: **Seq** = must run after its dependencies; **Par** = can run in parallel with other tasks sharing the same dependencies. Each task ≤ 30 min for one agent.

### Milestone A: Foundation

**T1. Scaffold project** · Seq · Completeness: 9/10
- Create: `package.json`, `vite.config.ts` (React, Tailwind, PWA plugin stub, Vitest config with `jsdom`), `tsconfig.json` (strict), `index.html`, `eslint.config.js` (incl. layering rule), `.prettierrc`, `playwright.config.ts` (mobile 360×780 + desktop projects), `netlify.toml` (SPA redirect, security headers), `src/main.tsx`, `src/App.tsx` (placeholder), `src/index.css` (Tailwind import).
- Scripts: `dev`, `build`, `preview`, `test`, `test:e2e`, `lint`, `typecheck`.
- Tests: a smoke test `src/App.test.tsx` renders; `npm run build` passes.
- Deps: none.

**T2. Domain types and date utilities** · Seq · Completeness: 10/10 · **Sign-off gate**
- Create: `src/domain/types.ts` (`BaseRecord {id, createdAt, updatedAt, deleted}`, `Section`, `Stage` 0 to 5, `Settings`, `Topic`, `StageEvent`, `Session`, `Mock`, `Deadline`, `Phase`, `PlanWeek {weekStart, phaseId, days[7]{date, minutesBySection}, assignments[{topicId, section, minutes}], dueTopicIds[], mockDays[]}`, `ScoreBreakdown`, `Banner`), `src/domain/dates.ts` (`toLocalDate`, `weekStart` (Monday), `dayOfWeek` 1 to 7, `addDays`, `eachDay`, `isFuture`), `src/domain/ids.ts` (`newId()` via `crypto.randomUUID`).
- Tests: `src/domain/dates.test.ts`: Sunday maps to previous Monday; Monday maps to itself; 14 Dec 2026 is a Monday; year boundary (28 Dec 2026 to 3 Jan 2027 same week); day-of-week for all 7 days.
- Deps: T1.

**T3. Syllabus seed, phases, weekly templates** · Par (with T4) · Completeness: 9/10
- Create: `src/domain/syllabus-seed.ts` (Appendix A: groups, topics, estimates, `packed: false` for Reading Comprehension), `src/domain/phases.ts` (`defaultPhases(start, exam)`, `phaseForWeek`), `src/domain/templates.ts` (`weekTemplate(phase, settings, weekIndexInPhase)` returning per-day minutes by section; Phase 2 sectional/mock Saturdays; Phase 3 mock Saturdays and alternate Sundays; proportional scaling; zero-minute weekend days).
- Tests: `templates.test.ts`: default Phase 1 week = QA 405, DILR 310, VARC 245, Revision 120 (A3); scaling at weekday 60 halves weekday minutes; Saturday 0 gives empty Saturday (A4); Phase 2 alternate-Saturday mock. `syllabus-seed.test.ts`: 31 QA, 12 DILR, 6 VARC topics; totals 124/72/20 h; unique names per section. `phases.test.ts`: week whose Monday is 26 Apr 2027 is Phase 1, 3 May 2027 is Phase 2; exam-day boundary.
- Deps: T2.

**T4. Input validation schemas** · Par (with T3) · Completeness: 10/10
- Create: `src/domain/validation.ts` with zod schemas: `settingsInput` (exam ≥ today + 14 d, minute ranges, low-minutes warning flag), `topicInput`, `sessionInput` (date not future and ≥ plan start, minutes 5 to 600, correct ≤ attempted, note ≤ 500), `mockInput` (correct + wrong ≤ attempted per section, score −100 to 300, percentile 0 to 100 with ≤ 2 decimals), `deadlineInput`.
- Tests: `validation.test.ts`: A2, A11, A13, A30, every range boundary (min, min−1, max, max+1), duplicate topic name check helper.
- Deps: T2.

**T5. Dexie database and repository** · Seq · Completeness: 9/10 · **Sign-off gate**
- Create: `src/data/db.ts` (Dexie v1: `settings: 'id'`, `topics: 'id, section, hidden'`, `stageEvents: 'id, topicId, at'`, `sessions: 'id, date, topicId'`, `mocks: 'id, date'`, `deadlines: 'id, date'`, `planWeeks: 'weekStart'`, `meta: 'key'`; call `navigator.storage.persist()` on first run), `src/data/repo.ts` (create/update stamps `updatedAt`; soft delete; `restore(id)` for undo; `logSession` enforces 960 min/day (A12); `setStage` writes topic stage + `StageEvent`; `deleteTopic` refuses when sessions exist (A17); `replaceAll(backup)` in one transaction).
- Tests: `src/data/repo.test.ts` with `fake-indexeddb`: A12, A14 (soft delete + restore), A17, timestamps update on edit, soft-deleted rows excluded from queries, `replaceAll` is atomic (throw mid-way leaves old data).
- Deps: T2, T4.

### Milestone B: Domain engines (pure functions)

**T6. Plan generator** · Seq · Completeness: 9/10
- Create: `src/domain/plan.ts` `generatePlan({settings, topics, phases, fromWeek, existingWeeks}) → PlanWeek[]`. Packs visible, packed topics in syllabus order per section into section minutes; topics span weeks; sets `dueTopicIds`; overflow carries into next phase; never rewrites weeks before `fromWeek`; returns capacity overflow per phase.
- Tests: `plan.test.ts`: A1 (weeks from plan-start Monday to exam week), A3, A4, A5 (overflow lands in Phase 2 + overflow counts), topic spanning two weeks gets one due week, hidden topics excluded, regeneration keeps ended weeks identical.
- Deps: T3.

**T7. Re-flow** · Seq · Completeness: 9/10
- Create: `src/domain/reflow.ts` `reflow({plan, topics, sessions, today}) → {plan, summary, atRisk}`. Remaining = max(30, estimate − logged minutes on topic); carried topics go first in current week; topics already at target are removed and capacity pulls later topics forward; phase end fixed.
- Tests: `reflow.test.ts`: A6, A7 (idempotent: deep-equal on second run), A8, A9, topic with more logged minutes than estimate still gets 30 min.
- Deps: T6.

**T8. Weekly score and comparison** · Par (with T9, T10, T12) · Completeness: 10/10
- Create: `src/domain/score.ts` `weekScore({planWeek, throughDay, sessions, stageEvents, mocks, phaseId}) → ScoreBreakdown {E, C, R, weights, score, raw}`, `compareWeeks(thisB, lastB) → {verdict, diff}`, `weeklyHistory(...)`.
- Tests: `score.test.ts`: A18 (E = 83.3), A19 (weights 57.1/42.9), A20 (30/20/50), A21 (+3.5 Ahead), A22 (+2.9 Level), A23 (baseline), A24 (R = 79), net stage moves floor at 0 (A16 effect), caps at 120, last week empty scores 0, mock without percentile ignored for R's percentile half.
- Deps: T6 (PlanWeek shape; tests use fixtures).

**T9. Streak** · Par · Completeness: 10/10
- Create: `src/domain/streak.ts` `computeStreak({dailyMinutes, thresholds, planStart, today}) → {current, longest, tokenUsedThisWeek, minutesToKeep}`.
- Tests: `streak.test.ts`: A25, A26, A27, A28, token resets each Monday, today not judged until day ends, editing history recomputes (pure function over input), streak across week boundary.
- Deps: T2.

**T10. Deadline status** · Par · Completeness: 9/10
- Create: `src/domain/deadlines.ts` `deadlineStatus({deadline, topics, plan, today, overflow}) → 'Done'|'On track'|'At risk'|'Missed'` + detail text.
- Tests: `deadlines.test.ts`: A31, A32, phase deadline At risk from overflow (A5/A8), Done when all linked topics at target, deadline today not Missed.
- Deps: T6.

**T11. Personal bests and banners** · Seq · Completeness: 9/10
- Create: `src/domain/bests.ts` `personalBests(history, mocks, streak)`, `newBests(prev, next)`; `src/domain/banners.ts` `pickBanners(state) → Banner[]` (max 3, priority per B11, every text contains a number: C10).
- Tests: `bests.test.ts`: A29, section accuracy best needs ≥ 30 attempted. `banners.test.ts`: priority order, cap 3, backup reminder > 7 days (A36), every banner text matches `/\d/`.
- Deps: T8, T9, T10.

**T12. ICS export** · Par · Completeness: 9/10
- Create: `src/domain/ics.ts` `buildIcs({plan, deadlines, settings}) → string`: RFC 5545 (`VCALENDAR`, `VEVENT`, `RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR` for weekday slot, separate for SA,SU), `VALARM` at start and `-P3D` for deadlines, stable `UID` = `<kind>-<entityId>@cat-tracker`, CRLF line endings, 75-octet line folding, text escaping; `icsFingerprint()` for "plan changed since last export".
- Tests: `ics.test.ts`: A33 (same input gives same UIDs; changed minutes changes DTEND but not UID), line length ≤ 75 octets, escaping of `,` `;` newline, deadline alarms present.
- Deps: T6.

**T13. Backup export and restore** · Par (with Milestone B) · Completeness: 10/10
- Create: `src/domain/backup.ts` zod `backupV1` schema, `buildBackup(data)`, `parseBackup(json) → {ok, data, counts} | {ok:false, reason}`; `src/data/backup-io.ts` (read all tables, call `repo.replaceAll`, set `meta.lastBackupAt`, set `localStorage['cat.hasData']`).
- Tests: `backup.test.ts`: round trip equal (A34), newer `schemaVersion` rejected (A35), missing field rejected with field path, out-of-range value rejected, counts correct.
- Deps: T4, T5.

### Milestone C: UI (Phase 1)

**T14. App shell, navigation, PWA** · Par (after T1) · Completeness: 8/10
- Create: `src/App.tsx` (router: `/setup`, `/`, `/plan`, `/syllabus`, `/scoreboard`, `/mocks`, `/deadlines`, `/settings`; redirect to `/setup` when no settings), `src/ui/components/BottomNav.tsx` (Today, Plan, Syllabus, Score, More), `src/ui/components/Sheet.tsx`, `src/ui/components/Toast.tsx` (with Undo), `src/ui/components/Banner.tsx`; PWA manifest (name, icons 192/512/maskable, `display: standalone`, theme colour) in `vite.config.ts`; `public/icons/*`.
- Tests: `App.test.tsx`: redirects to setup when empty; nav renders 5 items. Lighthouse PWA installability check in T24.
- Deps: T1.

**T15. Setup screen, plan persistence, Monday re-flow trigger** · Seq · Completeness: 9/10
- Create: `src/ui/screens/Setup.tsx` (B1 form, inline errors, low-minutes warning), `src/data/plan-store.ts` (`initialise(settings)`: seed topics, generate plan, create phase/exam deadlines; `ensureReflow(today)`: run `reflow` if `meta.lastReflowWeek < weekStart(today)`, store summary in `meta.lastReflowSummary`; `replanNow()`; `rerunSetup(settings)` regenerates future weeks only).
- Tests: `Setup.test.tsx`: A1, A2, warning when weekly minutes < 300. `plan-store.test.ts`: re-flow runs once per week; re-run setup leaves sessions and past weeks untouched.
- Deps: T5, T6, T7, T14.

**T16. Log session sheet** · Par (with T18, T21) · Completeness: 9/10
- Create: `src/ui/screens/LogSession.tsx` (opened from a floating "+" on every screen; defaults: today, section and topic from today's plan, type Practice; quick-pick minutes; correct/attempted steppers; "Mark as Learned" prompt; edit mode for existing session), `src/ui/components/QuickMinutes.tsx`.
- Tests: `LogSession.test.tsx`: A10 (≤ 4 interactions with defaults: open, pick 45, save), A11, A12 message, A13 (date input max = today), A14 (Undo toast), A15 (edit updates score via live query).
- Deps: T5, T14.

**T17. Today screen** · Seq · Completeness: 9/10
- Create: `src/ui/screens/Today.tsx`, `src/data/hooks.ts` (`useSettings`, `useTodayPlan`, `useWeekComparison`, `useStreak`, `useBanners`, `useDaysToExam`), `src/ui/components/ScoreCompare.tsx` (this vs last week, verdict, E/C/R breakdown on tap).
- Tests: `Today.test.tsx`: A21, A22, A23, A28, A36 banner, max 3 banners, days-to-exam count.
- Deps: T8, T9, T11, T15, T16.

**T18. Syllabus screen** · Par · Completeness: 9/10
- Create: `src/ui/screens/Syllabus.tsx` (sections as tabs, groups collapsible, per-section stage distribution bar and readiness %), `src/ui/components/StageSelect.tsx`, add/edit/hide/delete topic sheet.
- Tests: `Syllabus.test.tsx`: A16 (backward move recorded), A17 (only Hide offered), duplicate-name error, readiness % = average stage ÷ 5.
- Deps: T5, T14.

**T19. Plan screen** · Seq · Completeness: 8/10
- Create: `src/ui/screens/Plan.tsx` (week picker, per-day minutes by section, assigned topics with progress, due topics, mock days, phase label, "Re-plan now" button, At-risk callout with topic/hour counts).
- Tests: `Plan.test.tsx`: renders current week by default, Re-plan now calls `replanNow` and shows summary, At-risk callout appears with overflow.
- Deps: T15.

**T20. Scoreboard screen** · Par (with T19, T22) · Completeness: 8/10
- Create: `src/ui/screens/Scoreboard.tsx` (live comparison, raw side-by-side metrics, weekly history bar chart via Recharts with any-two-weeks compare picker, personal bests list with dates), `src/ui/components/WeekChart.tsx`.
- Tests: `Scoreboard.test.tsx`: history lists every completed week; picking two weeks shows both scores; bests show dates.
- Deps: T8, T11, T14.

**T21. Mocks screen** · Par · Completeness: 9/10
- Create: `src/ui/screens/Mocks.tsx` (list, add/edit form with per-section rows, section accuracy trend line, best percentile).
- Tests: `Mocks.test.tsx`: A30, full mock without percentile saves, trend renders with 2+ mocks.
- Deps: T5, T14.

**T22. Deadlines screen** · Par · Completeness: 8/10
- Create: `src/ui/screens/Deadlines.tsx` (seeded + custom, status chips, add/edit custom with linked topics, phase deadlines link to phase-date editing in Settings).
- Tests: `Deadlines.test.tsx`: A31, A32, seeded deadline can't be deleted.
- Deps: T10, T14.

**T23. Settings screen** · Seq · Completeness: 9/10
- Create: `src/ui/screens/Settings.tsx` (edit B1 values → `rerunSetup`; phase dates; streak thresholds; ICS download + "plan changed" flag via `icsFingerprint`; backup export, restore with counts + confirm; days since last backup; empty-DB + `cat.hasData` flag → restore prompt on launch).
- Tests: `Settings.test.tsx`: A33 flag, A34 restore flow with confirm, A35 error message, restore prompt when DB empty but flag set.
- Deps: T12, T13, T15.

### Milestone D: Verify and ship Phase 1

**T24. End-to-end tests** · Seq · Completeness: 9/10
- Create: `e2e/first-run.spec.ts` (setup → log 45 min QA → Today shows score and streak message), `e2e/offline.spec.ts` (A37: go offline via `context.setOffline(true)`, log session + change stage, reload, data present), `e2e/layout.spec.ts` (A38: every route at 360 px, assert `scrollWidth <= clientWidth`), `e2e/backup.spec.ts` (export, clear storage, restore, counts match).
- Run: `npm run test`, `npm run test:e2e`, `npm run build && npx lighthouse` PWA installability check.
- Deps: T15 to T23.

**T25. Deploy Phase 1** · Seq · Completeness: 8/10
- Netlify site from the repo (build `npm run build`, publish `dist`); verify HTTPS, install on phone (Android/iOS Add to Home Screen) and laptop; import the `.ics` into the phone calendar; first backup exported.
- Deliverable: live URL noted in `README.md` with install steps.
- Deps: T24.

### Milestone E: Phase 2 (gated: start only after 7+ days of daily Phase 1 use)

**T26. ADR: Supabase backend and Web Push** · Seq · Completeness: 8/10
- Create: `docs/adr/0001-supabase-backend-and-web-push.md` (context, decision, alternatives: Firebase, own server; consequences: iOS Home Screen requirement, free-tier pause, data ownership). No doc store is configured, so the ADR lives in the repo.
- Deps: T25 + gate.

**T27. Database schema and RLS** · Seq · Completeness: 10/10
- Create: `supabase/config.toml`, `supabase/migrations/0001_init.sql` (tables `settings, topics, stage_events, sessions, mocks, deadlines, plan_weeks` mirroring Dexie v1 with `owner_id uuid not null default auth.uid()`, `updated_at`, `deleted`; index `(owner_id, updated_at)`; RLS enabled; policies `using (owner_id = auth.uid()) with check (owner_id = auth.uid())` for select/insert/update; no delete policy, soft delete only), `supabase/migrations/0001_init.down.sql`.
- Tests: `supabase/tests/rls.test.ts` (Vitest against `supabase start` local stack, two users): A39 (B cannot select/update A's rows by id), A40 (anon gets nothing).
- Deps: T26. See Data Layer.

**T28. Auth and first sign-in choice** · Seq · Completeness: 9/10
- Create: `src/sync/supabase.ts` (client with anon key from `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`), `src/ui/screens/Account.tsx` (magic-link sign-in, sign-out, "Sync with account" toggle), first-sign-in dialog: device-only data → upload; both have data → "Use account data" / "Upload this device's data" (A43).
- Tests: `Account.test.tsx` with mocked client: A43 branches, toggle off disables sync.
- Deps: T27.

**T29. Sync engine** · Seq · Completeness: 9/10
- Create: Dexie v2 (additive: `outbox: '++seq, table, id'`, `meta.syncCursor`), `src/sync/sync.ts` (`enqueue` hook on repo writes, `push()` upserts outbox in batches of 200, `pull()` rows with `updated_at > cursor`, last-write-wins by `updatedAt`, triggers: open, change (debounce 2 s), `online` event), `src/data/repo.ts` modified to enqueue when sync enabled.
- Tests: `sync.test.ts` (fake-indexeddb + mocked Supabase): A41 (disjoint edits merge), A42 (later `updatedAt` wins on both sides), offline queue survives reload, failed push keeps outbox, soft delete syncs.
- Deps: T28.

**T30. Sync status UI** · Par (with T31) · Completeness: 8/10
- Modify: `src/ui/components/BottomNav.tsx` or header: "Not synced" indicator with pending count; Account screen shows last sync time.
- Tests: indicator shows when outbox non-empty and network fails.
- Deps: T29.

**T31. Push subscription and service worker** · Par (with T30) · Completeness: 8/10
- Modify: `vite.config.ts` to `injectManifest`; create `src/sw.ts` (precache + `push` handler + `notificationclick` opening `/`), `src/sync/push.ts` (permission request, `pushManager.subscribe` with VAPID public key, save to `push_subscriptions`), notification settings per type in Account screen, iOS non-standalone explanation (A47); `supabase/migrations/0002_push.sql` (+ down): `push_subscriptions(owner_id, endpoint unique, keys, created_at)`, `notification_log(owner_id, type, sent_at, local_date)`, settings gain `tz`, `quiet_start`, `quiet_end`, per-type toggles; RLS same pattern.
- Tests: `push.test.ts` (mocked `PushManager`): subscribe saves once, unsupported browser shows explanation; RLS test extended for new tables.
- Deps: T27, T28.

**T32. Notify function and schedule** · Seq · Completeness: 9/10
- Create: `supabase/functions/notify/index.ts` (service-role client; for each user with subscriptions: compute local time from `tz`; decide due types for this 15-min window; reuse `src/domain/score.ts`, `streak.ts`, `deadlines.ts` via relative import bundled by Supabase CLI; enforce cap 2/day and quiet hours via `notification_log`; priority deadline > nudge > weekly > behind-pace; send with `web-push`; delete subscription on 404/410), `supabase/functions/notify/messages.ts` (templates, all contain numbers), `supabase/migrations/0003_cron.sql` (pg_cron `*/15 * * * *` calling the function via `pg_net`; down script unschedules).
- Tests: `notify.test.ts` (pure decision function `decideNotifications(userState, now)`): A44, A45, A46, A48, behind-pace only on Wednesday when Behind, toggled-off types skipped.
- Deps: T29, T31.

**T33. Phase 2 verification and deploy** · Seq · Completeness: 8/10
- E2E against local Supabase: sign in on two browser contexts, log on one, appears on other; push received in Chromium with a test VAPID key. Deploy migrations and function to the Supabase project, set Netlify env vars, enable "Sync with account" on phone and laptop, verify a real 20:00 nudge and the Sunday report. Check the project isn't paused after 7 days.
- Deps: T30, T32.

### Parallelism summary

```
T1 ─► T2 ─┬─► T3 ─► T6 ─┬─► T7 ──────────────┐
          │             ├─► T8 ─┐            │
          │             ├─► T10 ├─► T11      │
          │             └─► T12 │            │
          ├─► T9 ───────────────┘            │
          └─► T4 ─► T5 ─► T13                │
T1 ─► T14 ─┬─► T16, T18, T21 (Par)           │
           └─► T15 (needs T5,T6,T7) ─► T19, T23 ─► T17, T20, T22 ─► T24 ─► T25
                                                   [gate: 7 days use]
T26 ─► T27 ─► T28 ─► T29 ─► T30 ┐
               └──────► T31 ────┴─► T32 ─► T33
```

## Data Layer

- **Phase 1 (IndexedDB via Dexie):** v1 schema in T5. Future changes = new Dexie version with additive stores/indexes only; upgrade functions must be idempotent. Backup before any deploy that bumps the version.
- **Phase 2 (Postgres via Supabase):** migrations 0001 (tables + RLS), 0002 (push + settings columns), 0003 (cron). All small new tables, no locking concerns. Each has a `down` script. Run `/bstack:migrate`-style review (reversibility, idempotency: `create table if not exists`, `create policy` guarded by `drop policy if exists`) before applying. No one-way schema changes planned. Dexie v2 adds `outbox` (additive).

## Test Coverage Table

| Behavior | File | Type | Edge cases covered |
|---|---|---|---|
| Week/date math | `src/domain/dates.test.ts` | unit | Sunday→Monday, year boundary, all weekdays |
| Syllabus seed & templates (B2, B3) | `src/domain/templates.test.ts`, `syllabus-seed.test.ts`, `phases.test.ts` | unit | A3, A4, scaling, phase boundaries, totals |
| Input validation (B1, B5, B6, B7) | `src/domain/validation.test.ts` | unit | A2, A11, A13, A30, every range boundary |
| Repository rules | `src/data/repo.test.ts` | integration (fake-indexeddb) | A12, A14, A17, timestamps, atomic replace |
| Plan generation (B3) | `src/domain/plan.test.ts` | unit | A1, A3, A4, A5, spanning topics, hidden topics, past weeks frozen |
| Re-flow (B4) | `src/domain/reflow.test.ts` | unit | A6, A7, A8, A9, 30-min floor |
| Weekly score (B9) | `src/domain/score.test.ts` | unit | A16, A18 to A24, caps, empty last week |
| Streak (B8) | `src/domain/streak.test.ts` | unit | A25 to A28, token reset, week boundary |
| Deadlines (B7) | `src/domain/deadlines.test.ts` | unit | A5, A8, A31, A32 |
| Bests & banners (B10, B11) | `src/domain/bests.test.ts`, `banners.test.ts` | unit | A29, A36, priority, cap 3, numbers in text (C10) |
| ICS export (B12) | `src/domain/ics.test.ts` | unit | A33, folding, escaping, alarms |
| Backup (B13) | `src/domain/backup.test.ts` | unit | A34, A35, field-path errors |
| Setup + re-flow trigger (B1, B4) | `Setup.test.tsx`, `plan-store.test.ts` | component / integration | A1, A2, once-per-week re-flow |
| Log session (B5) | `LogSession.test.tsx` | component | A10 to A15 |
| Today (B11) | `Today.test.tsx` | component | A21 to A23, A28, A36 |
| Syllabus UI (B2) | `Syllabus.test.tsx` | component | A16, A17, readiness |
| Plan / Scoreboard / Mocks / Deadlines / Settings UI | `Plan.test.tsx`, `Scoreboard.test.tsx`, `Mocks.test.tsx`, `Deadlines.test.tsx`, `Settings.test.tsx` | component | A30 to A35, re-plan, history compare |
| First run, offline, layout, backup | `e2e/*.spec.ts` | e2e (Playwright) | A1, A37, A38, A34 |
| RLS / IDOR (B14) | `supabase/tests/rls.test.ts` | integration (local Supabase) | **A39 (user B cannot read/write user A's rows)**, A40 |
| Auth choice (B14) | `Account.test.tsx` | component | A43 |
| Sync (B14) | `src/sync/sync.test.ts` | integration | A41, A42, offline queue, soft deletes |
| Push subscribe (B15) | `src/sync/push.test.ts` | unit | A47, unsupported browser |
| Notification decisions (B15) | `supabase/functions/notify/notify.test.ts` | unit | A44 to A46, A48, toggles, priority drop |

## Auth & Data-Safety Impact

- **Phase 1:** no accounts, no network writes. Data stays in the browser profile (spec C6). `navigator.storage.persist()` requested to reduce eviction. Backup files contain personal study data only, no credentials.
- **Phase 2:**
  - Every table has `owner_id` defaulting to `auth.uid()` and RLS `using` + `with check` on `owner_id = auth.uid()`. No delete policy (soft delete only).
  - Client ships only the anon key. The service-role key exists only in the `notify` function's secrets.
  - IDOR-negative test A39 is a release blocker for T33.
  - VAPID private key stored as a Supabase function secret, never in the repo. `.env*` in `.gitignore`.
  - Push payloads contain only the message text, no raw data.

## Risks

| # | What could go wrong | Blast radius | Mitigation | Detection |
|---|---|---|---|---|
| R1 | Score, streak, or re-flow logic is subtly wrong (e.g. pace-to-date uses the wrong day range), so the app says "Behind" when I'm not. This attacks the core motivation loop. | Me; motivation and trust in the app | All rules are pure functions in `src/domain` with tests mapped 1:1 to spec criteria (A6 to A9, A18 to A28); Today shows the E/C/R breakdown on tap so I can sanity-check | Breakdown doesn't match my own count; failing unit tests in CI (`npm test` on every push) |
| R2 | Local data loss: iOS evicts storage of an unused PWA, or I clear browser data. Weeks of history gone. | All Phase 1 history | `storage.persist()`, backup reminder after 7 days (A36), empty-DB + `localStorage` flag triggers a restore prompt, Phase 2 sync as the long-term fix | Restore prompt appears; backup age shown in Settings |
| R3 | Push notifications unreliable (iOS needs Home Screen install, free-tier project pause, wrong time zone in cron). | Phase 2 motivation feature only; core app unaffected | ICS calendar reminders stay as the baseline; `tz` stored per user; cron every 15 min with idempotent `notification_log`; T33 checks the project isn't paused after 7 days | `notification_log` gaps; Account screen shows "last notification sent"; missing Sunday report |

## Review record

**2026-12-14 · eng lens (pre-implementation, inline)** · Verdict: approved with 3 amendments, applied below.

| # | Finding | Severity | Amendment |
|---|---|---|---|
| 1 | The Phase 2 `notify` edge function (Deno) reuses `src/domain/score.ts`, `streak.ts`, `deadlines.ts`. If those import `date-fns`, bundling for Deno gets fragile. | must-fix | `src/domain/dates.ts` is written with no third-party imports. Rule: `src/domain` may import only `zod`, and only from `validation.ts` and `backup.ts`; the engines (`plan`, `reflow`, `score`, `streak`, `deadlines`, `bests`, `banners`, `ics`) import nothing outside `src/domain`. Enforced by the ESLint layering rule in T1. date-fns stays available to `src/ui` for display formatting. |
| 2 | Phase 2 pull cursor uses `updated_at`, which is set by the client clock. A phone with a slow clock could write rows with an older timestamp than the cursor, and the laptop would never pull them. | must-fix (P2) | T27: add `server_updated_at timestamptz` set by a `before insert or update` trigger to `now()`, indexed with `owner_id`. T29: pull uses `server_updated_at > cursor`; last-write-wins still compares client `updated_at`. |
| 3 | Revision minutes are planned as a pseudo-section, but sessions only accept VARC/DILR/QA. | clarify | Effort (E) compares total logged minutes with total planned minutes (Revision included), so a revision session logged under any section with type `Revision` counts. No schema change. |

Gates unchanged: data-model sign-off after T2 and T5; Phase 2 gated on 7 days of use.
