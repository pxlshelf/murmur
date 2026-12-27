-- T-013: silent_jobs finds jobs with no ok run within their limit, with a fixed clock; the health
-- endpoint's watchdog_last_ok is open to anon and says only a time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

delete from public.job_runs; -- inside this test's transaction only
select is((select count(*)::int from public.silent_jobs('2026-12-21 12:00Z')), 0, 'no runs at all: nothing to call silent yet');

insert into public.job_runs (job, correlation_id, started_at, finished_at, status, error) values
  ('collect', gen_random_uuid(), '2026-12-21 11:20Z', '2026-12-21 11:20Z', 'ok', null),    -- 40 min ago: fine
  ('process', gen_random_uuid(), '2026-12-21 11:40Z', '2026-12-21 11:40Z', 'ok', null),    -- 20 min ago: silent
  ('process', gen_random_uuid(), '2026-12-21 11:55Z', '2026-12-21 11:55Z', 'failed', 'x'); -- failures don't count
select is((select array_agg(job order by job) from public.silent_jobs('2026-12-21 12:00Z')), array['process'],
  'process is silent after 15 min without an ok run; collect is not at 40 min');
select is((select array_agg(job order by job) from public.silent_jobs('2026-12-21 12:06Z')), array['collect', 'label', 'process'],
  'collect is silent after 45 min, and label, which never ran');
select is((select last_ok from public.silent_jobs('2026-12-21 12:00Z') where job = 'process'), '2026-12-21 11:40Z'::timestamptz,
  'it says when the job last succeeded');
select is((select count(*)::int from public.silent_jobs('2026-12-22 13:30Z') where job = 'retention' and last_ok is null), 1,
  'a job that never ran counts from the first run of any job (26 h for retention)');

insert into public.job_runs (job, correlation_id, finished_at, status) values ('watchdog', gen_random_uuid(), '2026-12-21 11:58Z', 'ok');
set local role anon;
select is(public.watchdog_last_ok(), '2026-12-21 11:58Z'::timestamptz, 'anon can read when the watchdog last finished ok');
select throws_ok('select * from public.silent_jobs()', '42501', null, 'but not the job list');
reset role;

select * from finish();
rollback;
