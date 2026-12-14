# Supabase backend (Phase 2)

Schema, push tables and the cron job for the CAT tracker. See `docs/adr/0001-supabase-backend-and-web-push.md`.
No secrets live in this repo.

## 1. Create a project

1. Create a free project at supabase.com. Note the project ref, the anon key and the service-role key (Project Settings > API).
2. Authentication > URL Configuration: set Site URL to your deployed origin and add it (plus `http://localhost:4173`) to Redirect URLs. Email provider must be enabled (magic link).

## 2. Run the migrations in order

Run only the non-`.down` files, in this order:

1. `migrations/0001_init.sql` (tables, RLS, `a_ignore_stale_write` + `b_set_server_updated_at` triggers)
2. `migrations/0002_push.sql` (push tables)
3. `migrations/0003_cron.sql` (pg_cron + pg_net job; needs step 3 settings to actually work)
4. `migrations/0004_leaderboard.sql` (opt-in public leaderboard: `leaderboard` table + `leaderboard_public` view; independent of 0002/0003)

Easiest: `DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres' supabase/apply-migrations.sh`
(psql required; applies 0001 to 0004 in order, each in a transaction; the connection string comes from the environment, nothing is stored).
Or paste each file into the dashboard SQL editor.

File-naming gotcha: the Supabase CLI (`supabase db push`, `supabase start`) only applies files named `<timestamp>_name.sql`,
so it silently ignores `0001_init.sql` etc. CLI users should copy them to timestamped names, in order, into a folder the CLI reads
(never copy the `.down.sql` files there), e.g.
`cp migrations/0001_init.sql migrations/20260101000001_init.sql` (then `...000002_push.sql`, `...000003_cron.sql`, `...000004_leaderboard.sql`), and keep the copies in sync.

All files are idempotent. To roll back, run the matching `.down.sql` in reverse order (4, 3, 2, 1). `0001.down` deletes all synced data; `0004.down` deletes the leaderboard rows only.

Write semantics: an UPDATE whose `updated_at` is older than the stored row is silently skipped by the `a_ignore_stale_write` trigger
(last-write-wins by client `updated_at`, no error, `server_updated_at` not bumped). Triggers fire alphabetically, so it runs before `b_set_server_updated_at`.

### Leaderboard only (0004)

If the app is already set up, you only need `supabase/setup-leaderboard.sql`: paste it into the SQL editor and run it (safe to run twice).
Everyone signed in can read the board through the `leaderboard_public` view (display name and scores, never owner ids or emails).
To remove an abusive entry, run in the SQL editor: `delete from public.leaderboard where display_name = '<the name>';`

## 3. Set the two database settings (once, in the SQL editor)

```sql
alter database postgres set app.settings.functions_url = 'https://<project-ref>.supabase.co/functions/v1';
alter database postgres set app.settings.service_role_key = '<service role key>';
```

Or store them in Vault and edit the `current_setting(...)` calls in `0003_cron.sql` (see comments there).
Check runs afterwards with `select * from cron.job_run_details order by start_time desc limit 5;`.

## 4. VAPID keys and function secrets

```sh
npx web-push generate-vapid-keys
supabase secrets set VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> VAPID_SUBJECT=mailto:you@example.com
supabase secrets set SERVICE_ROLE_KEY=<service role key>
```

The function reads exactly these four secrets: `SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
`SUPABASE_URL` is provided to functions automatically; a custom secret cannot start with `SUPABASE_`, hence `SERVICE_ROLE_KEY`.
Do not set `SUPABASE_URL` yourself. The public key also goes into the app's build env (Netlify) for `pushManager.subscribe`.
The private key and service-role key never go in the app or the repo.

## 5. Deploy the function

```sh
supabase functions deploy notify
```

Import caveat (UNVERIFIED, never deployed): `functions/notify` imports pure code from `src/domain/*.ts`, whose files use extensionless
relative imports (`'./dates'`). Plain Deno rejects those, so `functions/notify/deno.json` enables the unstable `"sloppy-imports"` flag.
I could not confirm that Supabase's bundler honours it. If deploy fails with a "module not found" for a `./dates`-style import,
pre-bundle with esbuild and deploy the bundle instead, for example
`npx esbuild supabase/functions/notify/index.ts --bundle --format=esm --platform=neutral --external:npm:* --outfile=<tmp>/notify/index.ts`
(rewriting the two bare specifiers to `npm:` ones first, or via `--alias`), and do not edit `src/domain`.
Also note the function's request check: it only accepts `Authorization: Bearer <SERVICE_ROLE_KEY>`, which the cron job in `0003_cron.sql` sends.

## Tests

`supabase/tests/rls.test.ts` needs a local stack (`supabase start`) with the migrations applied (see the header comment). Run with
`npx vitest run --config supabase/vitest.config.ts`. It is skipped when the env vars are absent. It covers the data tables, the
stale-write guard, the 0002 tables (push_subscriptions, notification_prefs, notification_log) and the 0004 leaderboard (row ownership, the owner-less public view, `is_me`, constraints and the case-insensitive unique name).
