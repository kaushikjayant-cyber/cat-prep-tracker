-- CAT tracker: tables, security rules, push tables. Paste into Supabase SQL Editor and click Run.
-- 0001_init: tables mirroring the Dexie v1 stores, owner-only RLS, server-set cursor column.
-- Idempotent: safe to run twice. Reverse with 0001_init.down.sql.
--
-- Every row is one client record:
--   id          client id (uuid string, or 'settings' / 'deadline-phase-1' / 'deadline-exam').
--               For plan_weeks the id column is called week_start (the Dexie primary key).
--   owner_id    defaults to auth.uid(); primary key is (owner_id, id) so two users may reuse ids.
--   data        the full client record as JSON.
--   updated_at  the client's updatedAt (used for last-write-wins on the client).
--   deleted     soft delete flag (there is NO delete policy and no delete grant).
--   server_updated_at  set by trigger to now(); the pull cursor (immune to client clock skew).
--
-- Two row triggers per table. Postgres fires same-event BEFORE row triggers in ALPHABETICAL order
-- of trigger name, so the names are chosen to force the order:
--   1. a_ignore_stale_write      (before update)            drops a write whose updated_at is older
--                                                           than the stored row (last-write-wins by
--                                                           client updated_at; an old device cannot
--                                                           overwrite a newer row).
--   2. b_set_server_updated_at   (before insert or update)  stamps server_updated_at = now().
-- If (1) returns NULL the row is skipped, (2) never runs and server_updated_at is NOT bumped, so
-- other devices do not re-pull a write that was ignored. An equal updated_at is NOT stale (applied).
-- With upsert (insert ... on conflict do update) a stale write is skipped silently with no error.
-- Do not rename these triggers without keeping a_ before b_.

create or replace function public.set_server_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_updated_at := now();
  return new;
end;
$$;

create or replace function public.ignore_stale_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return null; -- skip this UPDATE silently
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
  idcol text;
  tables text[] := array['settings', 'topics', 'stage_events', 'sessions', 'mocks', 'deadlines', 'plan_weeks'];
begin
  foreach t in array tables loop
    idcol := case when t = 'plan_weeks' then 'week_start' else 'id' end;

    execute format(
      'create table if not exists public.%I (
         %I text not null,
         owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
         data jsonb not null,
         updated_at timestamptz not null,
         deleted boolean not null default false,
         server_updated_at timestamptz not null default now(),
         primary key (owner_id, %I)
       )', t, idcol, idcol);

    execute format(
      'create index if not exists %I on public.%I (owner_id, server_updated_at)',
      t || '_owner_server_updated_idx', t);

    -- Legacy trigger name from earlier drafts of this file; drop so re-running does not double-fire.
    execute format('drop trigger if exists %I on public.%I', t || '_set_server_updated_at', t);

    execute format('drop trigger if exists a_ignore_stale_write on public.%I', t);
    execute format(
      'create trigger a_ignore_stale_write before update on public.%I
         for each row execute function public.ignore_stale_write()', t);

    execute format('drop trigger if exists b_set_server_updated_at on public.%I', t);
    execute format(
      'create trigger b_set_server_updated_at before insert or update on public.%I
         for each row execute function public.set_server_updated_at()', t);

    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (owner_id = auth.uid())',
      t || '_select_own', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (owner_id = auth.uid())',
      t || '_insert_own', t);

    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      t || '_update_own', t);

    -- No delete policy on purpose (soft delete only).
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke all on table public.%I from authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
  end loop;
end;
$$;

-- 0002_push: Web Push subscriptions, per-user notification preferences, send log.
-- Idempotent. Reverse with 0002_push.down.sql.

create table if not exists public.push_subscriptions (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  primary key (owner_id, endpoint)
);

create table if not exists public.notification_prefs (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  tz text not null default 'Asia/Kolkata',
  quiet_start text default '22:30',
  quiet_end text default '07:30',
  nudge boolean default true,
  weekly boolean default true,
  deadline boolean default true,
  behind boolean default true
);

-- Written only by the notify function (service role, bypasses RLS). The unique index means
-- a message type is never sent twice for the same local day and key.
create table if not exists public.notification_log (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id bigint generated always as identity primary key,
  type text check (type in ('nudge', 'weekly', 'deadline', 'behind')),
  sent_at timestamptz default now(),
  local_date text,
  key text
);

create unique index if not exists notification_log_once_idx
  on public.notification_log (owner_id, type, local_date, key);

alter table public.push_subscriptions enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notification_log enable row level security;

-- push_subscriptions: owner can select, insert, update, delete (unsubscribe).
drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using (owner_id = auth.uid());

-- notification_prefs: owner can select, insert, update. No delete.
drop policy if exists notification_prefs_select_own on public.notification_prefs;
create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists notification_prefs_insert_own on public.notification_prefs;
create policy notification_prefs_insert_own on public.notification_prefs
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists notification_prefs_update_own on public.notification_prefs;
create policy notification_prefs_update_own on public.notification_prefs
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- notification_log: owner can only read.
drop policy if exists notification_log_select_own on public.notification_log;
create policy notification_log_select_own on public.notification_log
  for select to authenticated using (owner_id = auth.uid());

revoke all on table public.push_subscriptions from anon;
revoke all on table public.notification_prefs from anon;
revoke all on table public.notification_log from anon;
revoke all on table public.push_subscriptions from authenticated;
revoke all on table public.notification_prefs from authenticated;
revoke all on table public.notification_log from authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;
grant select, insert, update on table public.notification_prefs to authenticated;
grant select on table public.notification_log to authenticated;
