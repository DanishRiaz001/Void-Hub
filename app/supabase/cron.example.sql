-- Example only. Run this once in the SQL editor of the ONLINE project, after the website is online (step X).
-- It calls the worker every 5 minutes. The worker itself decides what is due, in Pakistan time.
-- Docs: https://supabase.com/docs/guides/cron/quickstart
--       https://supabase.com/docs/guides/functions/schedule-functions
--       https://supabase.com/docs/guides/database/extensions/pg_net

-- 1. Turn on the two extensions (or use Integrations > Cron and Database > Extensions in the dashboard).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 2. Save the address and the secret in Vault. Replace both values here, run it, and do not save this file with them.
--    The secret is the same value as CRON_SECRET in the website's settings (at least 32 characters).
select vault.create_secret('https://YOUR-WEBSITE-ADDRESS/api/worker', 'void_hub_worker_url');
select vault.create_secret('YOUR_CRON_SECRET', 'void_hub_cron_secret');

-- 3. Call the worker every 5 minutes. Running this again replaces the job with the same name.
--    pg_net keeps the header in net.http_request_queue until the request has gone out.
select cron.schedule(
  'void-hub-worker',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'void_hub_worker_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'void_hub_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- 4. Supabase keeps the list of past runs for ever. This removes entries older than 7 days, every night.
select cron.schedule(
  'void-hub-clear-cron-history',
  '0 20 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$
);

-- To check:  select status_code, timed_out, error_msg, created from net._http_response order by created desc limit 5;
--            202 is right. 401 means that the two secrets are not the same.
-- To stop:   select cron.unschedule('void-hub-worker');
-- To change the secret: select vault.update_secret(id, 'NEW_VALUE') from vault.secrets where name = 'void_hub_cron_secret';
