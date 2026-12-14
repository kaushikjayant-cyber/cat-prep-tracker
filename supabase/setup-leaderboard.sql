-- CAT tracker leaderboard: paste into the Supabase SQL Editor and click Run. Safe to run twice.
-- This is supabase/migrations/0004_leaderboard.sql (only 0001 must be applied first). Undo with 0004_leaderboard.down.sql.
-- 0004_leaderboard: opt-in public leaderboard (display name + scores only).
-- Idempotent: safe to run twice. Reverse with 0004_leaderboard.down.sql.
--
-- Two objects:
--   public.leaderboard         one row per user who joined. Owner-only RLS: you can read, write
--                              and delete only your own row. Holds owner_id.
--   public.leaderboard_public  a VIEW that every signed-in user can read. It lists all rows but
--                              leaves out owner_id, so nobody can link a name to an account.
--
-- Why a view: RLS on the base table hides other people's rows, which is what we want for writes
-- but not for reading the board. The view runs with its owner's rights (security_invoker = false,
-- the default, stated explicitly) so it can read every row, and it exposes only the shared
-- columns plus is_me (owner_id = auth.uid()) so the app can highlight your own row.
-- Supabase's linter may warn about a "security definer view"; that is intended here.
--
-- Removing an abusive row (SQL editor, runs as the owner and bypasses RLS):
--   delete from public.leaderboard where display_name = '<the name>';
-- The user can join again under another name; to block someone for good, delete their account.
--
-- Scores are computed on the device, so a determined user can fake them. Names are only
-- format-checked here (the app also filters a short blocklist). Moderation is manual, as above.

create table if not exists public.leaderboard (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null
    constraint leaderboard_display_name_check
    check (display_name ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$'),
  week_start date not null,
  week_score numeric(5,1) not null
    constraint leaderboard_week_score_check check (week_score between 0 and 100),
  overall_score numeric(5,1) not null
    constraint leaderboard_overall_score_check check (overall_score between 0 and 100),
  weeks_counted int not null
    constraint leaderboard_weeks_counted_check check (weeks_counted between 0 and 200),
  mocks_taken int not null default 0
    constraint leaderboard_mocks_taken_check check (mocks_taken between 0 and 1000),
  best_mock_score int null
    constraint leaderboard_best_mock_score_check check (best_mock_score between -100 and 300),
  latest_mock_score int null
    constraint leaderboard_latest_mock_score_check check (latest_mock_score between -100 and 300),
  best_mock_percentile numeric(5,2) null
    constraint leaderboard_best_mock_percentile_check check (best_mock_percentile between 0 and 100),
  updated_at timestamptz not null default now()
);

-- One person per name, ignoring case ("Asha" and "asha" collide).
create unique index if not exists leaderboard_display_name_lower_idx
  on public.leaderboard (lower(display_name));

-- Keep updated_at honest: the server sets it on every update.
create or replace function public.leaderboard_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists leaderboard_touch_updated_at on public.leaderboard;
create trigger leaderboard_touch_updated_at
  before update on public.leaderboard
  for each row execute function public.leaderboard_touch_updated_at();

alter table public.leaderboard enable row level security;

-- Owner can select, insert, update and delete ONLY their own row.
drop policy if exists leaderboard_select_own on public.leaderboard;
create policy leaderboard_select_own on public.leaderboard
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists leaderboard_insert_own on public.leaderboard;
create policy leaderboard_insert_own on public.leaderboard
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists leaderboard_update_own on public.leaderboard;
create policy leaderboard_update_own on public.leaderboard
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists leaderboard_delete_own on public.leaderboard;
create policy leaderboard_delete_own on public.leaderboard
  for delete to authenticated using (owner_id = auth.uid());

revoke all on table public.leaderboard from public;
revoke all on table public.leaderboard from anon;
revoke all on table public.leaderboard from authenticated;
grant select, insert, update, delete on table public.leaderboard to authenticated;

-- The shared board. No owner_id. Owner rights (security_invoker = false) so it sees every row.
create or replace view public.leaderboard_public
  with (security_invoker = false)
  as
  select
    display_name,
    week_start,
    week_score,
    overall_score,
    weeks_counted,
    mocks_taken,
    best_mock_score,
    latest_mock_score,
    best_mock_percentile,
    updated_at,
    (owner_id = auth.uid()) as is_me
  from public.leaderboard;

revoke all on table public.leaderboard_public from public;
revoke all on table public.leaderboard_public from anon;
revoke all on table public.leaderboard_public from authenticated;
grant select on table public.leaderboard_public to authenticated;
