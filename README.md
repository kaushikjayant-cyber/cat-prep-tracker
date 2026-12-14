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

## Use it
**Live app:** https://cat-prep-tracker-dc6k.vercel.app

### Install on your devices
- **Android app file (.apk):** download `CAT-Tracker.apk` from the [latest release](https://github.com/kaushikjayant-cyber/cat-prep-tracker/releases/latest), open it on your phone and allow "Install unknown apps" when asked. Android may warn that it is from an unknown developer, because it is not from the Play Store. The app loads the live site, so it updates itself.
- **Any phone or laptop, no file needed:**
  - Android / Chrome or Edge on a laptop: browser menu, "Install app".
  - iPhone: open the link in Safari, Share, "Add to Home Screen". Notifications only work after this step.

Your study data stays on your own device. Signing in is optional and only needed to sync between devices.

### Deploying your own copy
The repo includes config for Vercel (`vercel.json`) and Netlify (`netlify.toml`). Import the repo, add the environment variables from `.env.example` if you want sync, and deploy.

## Phase 2: sync and notifications (optional, off by default)
Needs your own Supabase project. See `supabase/README.md`.
1. Create a project and run `supabase/apply-migrations.sh` (or copy the migrations to timestamped names for the Supabase CLI).
2. Copy `.env.example` to `.env`: set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.
3. In Supabase Auth, add your site URL and `<site>/account` as redirect URLs.
4. Deploy `supabase/functions/notify` with the secrets `SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

The SQL and the notify function have been reviewed but never run against a real project. Run `supabase/tests/rls.test.ts` against a test project first (see its header).

## Project layout
`src/domain` pure logic (plan, score, streak) · `src/data` IndexedDB storage · `src/sync` optional sync · `src/ui` screens · `docs/` brainstorm, spec, plan, ADR.
