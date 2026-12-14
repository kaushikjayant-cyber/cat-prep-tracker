# CAT Prep Tracker

A personal planner and progress tracker for CAT 2027. It works on phone and laptop, offline, and keeps your data on your own device.

## What it does
- Syllabus (QA, DILR, VARC) with a six-step stage for every topic.
- A personal plan from today to exam day: 2 hours on weekdays, long sessions on weekends. If you fall behind, it re-spreads the work.
- Log study sessions, mock tests and deadlines.
- Compete with your past self: this week versus last week, through the same weekday.
- Streak with one rest token a week, personal bests, calendar (.ics) export and backup/restore.
- Optional (Phase 2): sign in to sync devices and get motivational notifications.

## Run it
```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```
Browser tests: `npx playwright test` (set `PW_CHROMIUM_PATH` to a Chromium binary if you do not want a download).

## Install on your devices
Deploy `dist/` to any static host (Netlify config is in `netlify.toml`), open the URL, then:
- **Android / laptop Chrome:** use "Install app" in the browser menu.
- **iPhone:** Safari, Share, "Add to Home Screen". Notifications only work after this step.

## Phase 2: sync and notifications (optional, off by default)
Needs your own Supabase project. See `supabase/README.md`.
1. Create a project and run `supabase/apply-migrations.sh` (or copy the migrations to timestamped names for the Supabase CLI).
2. Copy `.env.example` to `.env`: set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.
3. In Supabase Auth, add your site URL and `<site>/account` as redirect URLs.
4. Deploy `supabase/functions/notify` with the secrets `SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

The SQL and the notify function have been reviewed but never run against a real project. Run `supabase/tests/rls.test.ts` against a test project first (see its header).

## Project layout
`src/domain` pure logic (plan, score, streak) · `src/data` IndexedDB storage · `src/sync` optional sync · `src/ui` screens · `docs/` brainstorm, spec, plan, ADR.
