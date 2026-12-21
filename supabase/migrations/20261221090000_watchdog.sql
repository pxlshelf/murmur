-- T-013: the watchdog (operations.md "Monitoring and alerts"). For now it checks one symptom:
-- a scheduled job with no successful run for too long ("job silent"). It posts one operator alert
-- per open problem: ops_alerts remembers what was already sent, and a row goes once it's fixed.

create table public.ops_alerts (
  key text primary key, -- such as job_silent:collect
  sent_at timestamptz not null default now()
);
alter table public.ops_alerts enable row level security;
revoke all on public.ops_alerts from anon, authenticated; -- the watchdog uses the service role

-- Jobs with no ok run within their limit (about three missed runs). A job that has never run counts
-- from the first job_runs row, so a fresh database doesn't alert for the daily job at once.
create function public.silent_jobs(p_now timestamptz default now())
returns table (job text, last_ok timestamptz)
language sql stable set search_path = '' as $$
  with limits (job, max_gap) as (values
    ('collect', interval '45 minutes'),
    ('process', interval '15 minutes'),
    ('retention', interval '26 hours')
  )
  select l.job, (select max(r.finished_at) from public.job_runs r where r.job = l.job and r.status = 'ok')
  from limits l
  where coalesce(
    (select max(r.finished_at) from public.job_runs r where r.job = l.job and r.status = 'ok'),
    (select min(r.started_at) from public.job_runs r)
  ) < p_now - l.max_gap
$$;
revoke execute on function public.silent_jobs(timestamptz) from public, anon, authenticated;
grant execute on function public.silent_jobs(timestamptz) to service_role;

-- For GET /api/health with the publishable key: when the watchdog last finished ok. Only a time,
-- nothing about any workspace.
create function public.watchdog_last_ok() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(finished_at) from public.job_runs where job = 'watchdog' and status = 'ok'
$$;
revoke execute on function public.watchdog_last_ok() from public;
grant execute on function public.watchdog_last_ok() to anon, authenticated, service_role;

select cron.schedule('watchdog', '*/5 * * * *', $$select public.invoke_job('watchdog')$$);
