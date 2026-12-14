-- Reverses 0001_init.sql. DESTROYS all synced data. Reverse order of creation.
drop table if exists public.plan_weeks;
drop table if exists public.deadlines;
drop table if exists public.mocks;
drop table if exists public.sessions;
drop table if exists public.stage_events;
drop table if exists public.topics;
drop table if exists public.settings;
-- Triggers (a_ignore_stale_write, b_set_server_updated_at), indexes, policies and grants go with the tables.
drop function if exists public.ignore_stale_write();
drop function if exists public.set_server_updated_at();
