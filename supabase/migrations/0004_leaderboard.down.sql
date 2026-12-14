-- Reverses 0004_leaderboard.sql. Deletes every leaderboard row (the board is only a copy of
-- scores; each person's own data on their device and in sync is untouched).
-- Policies, indexes, the trigger and grants go with the table.
drop view if exists public.leaderboard_public;
drop table if exists public.leaderboard;
drop function if exists public.leaderboard_touch_updated_at();
