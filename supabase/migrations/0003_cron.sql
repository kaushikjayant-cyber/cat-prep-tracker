-- 0003_cron: call the `notify` edge function every 15 minutes with pg_cron + pg_net.
-- Idempotent: cron.schedule(name, ...) replaces an existing job with the same name.
--
-- BEFORE this job can work, the project owner must set two database settings (once),
-- using real values from the Supabase dashboard. Never commit them:
--
--   alter database postgres set app.settings.functions_url = 'https://<project-ref>.supabase.co/functions/v1';
--   alter database postgres set app.settings.service_role_key = '<service role key>';
--
-- (Reconnect or run `select pg_reload_conf();` afterwards so new sessions pick them up.)
-- Alternative: store them in Vault (Dashboard > Vault, names functions_url and service_role_key)
-- and replace the current_setting(...) calls below with
--   (select decrypted_secret from vault.decrypted_secrets where name = 'functions_url')
-- If a setting is missing the job posts to a null URL and fails harmlessly; see cron.job_run_details.

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'notify-every-15-min',
  '*/15 * * * *',
  $job$
  select net.http_post(
    url := current_setting('app.settings.functions_url', true) || '/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $job$
);
