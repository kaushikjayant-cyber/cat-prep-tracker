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
