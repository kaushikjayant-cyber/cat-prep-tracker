-- Reverses 0002_push.sql. Deletes subscriptions, preferences and the send log.
-- Policies, indexes and grants go with the tables.
drop table if exists public.notification_log;
drop table if exists public.notification_prefs;
drop table if exists public.push_subscriptions;
