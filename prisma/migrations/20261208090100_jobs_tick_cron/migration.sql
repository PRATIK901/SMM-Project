-- Calls the app's /api/jobs/tick every minute from the database, with
-- Supabase Cron (pg_cron) and pg_net. SQL from Supabase's docs:
--   https://supabase.com/docs/guides/cron/install
--   https://supabase.com/docs/guides/database/extensions/pg_net
--   https://supabase.com/docs/guides/functions/schedule-functions (Vault pattern)
--
-- No secret is stored here. The URL and the shared secret are read from
-- Supabase Vault at call time, under the names 'jobs_tick_url' and
-- 'jobs_secret' (set them with `npm run jobs:setup`, or in the dashboard:
-- Project Settings > Vault). Until both exist, each run does nothing.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create extension if not exists pg_net with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public;

-- Returns pg_net's request id, or null when the Vault secrets aren't set.
create or replace function app_private.call_jobs_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  tick_url text;
  secret text;
begin
  select decrypted_secret into tick_url
    from vault.decrypted_secrets where name = 'jobs_tick_url';
  select decrypted_secret into secret
    from vault.decrypted_secrets where name = 'jobs_secret';
  if tick_url is null or secret is null then
    return null;
  end if;
  return net.http_post(
    url := tick_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-jobs-secret', secret
    ),
    body := jsonb_build_object('at', now()),
    -- The app answers as soon as jobs are queued and works after replying.
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function app_private.call_jobs_tick() from public;
revoke all on function app_private.call_jobs_tick() from anon, authenticated;

-- Same name again replaces the job, so re-running this is safe.
select cron.schedule('jobs-tick', '* * * * *', 'select app_private.call_jobs_tick()');
