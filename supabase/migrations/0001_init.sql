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
