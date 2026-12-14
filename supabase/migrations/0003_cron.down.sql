-- Reverses 0003_cron.sql: removes the scheduled job only.
-- The pg_cron / pg_net extensions are left installed (other jobs may use them).
do $$
begin
  if to_regclass('cron.job') is not null
     and exists (select 1 from cron.job where jobname = 'notify-every-15-min') then
    perform cron.unschedule('notify-every-15-min');
  end if;
end;
$$;
