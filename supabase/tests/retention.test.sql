-- TST-202 for raw payloads: with a fixed clock, the retention job deletes exactly the payloads
-- older than 30 days, keeps the posts made from them, and records its run.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

delete from public.job_runs where job = 'retention'; -- a local stack's daily run would count too

insert into public.job_runs (id, job, correlation_id) values ('f0000000-0000-0000-0000-000000000001', 'test', gen_random_uuid());
insert into public.raw_payloads (id, source, request_key, content_hash, fetched_at, payload, job_run_id) values
  ('f0000000-0000-0000-0000-00000000000a', 'hn', 'old', 'h1', '2026-11-19 23:59Z', '{}', 'f0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-00000000000b', 'hn', 'edge', 'h2', '2026-11-20 00:01Z', '{}', 'f0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-00000000000c', 'hn', 'new', 'h3', '2026-12-19 00:00Z', '{}', 'f0000000-0000-0000-0000-000000000001');
insert into public.posts (id, source, external_id, canonical_url, url_hash, raw_payload_id) values
  ('f0000000-0000-0000-0000-0000000000a1', 'hn', 'ret1', 'https://r.example/1', md5('https://r.example/1'), 'f0000000-0000-0000-0000-00000000000a');

-- The clock: 2026-12-20 00:00, so the cut is 2026-11-20 00:00.
select is(public.run_retention('2026-12-20 00:00Z'), 1, 'deletes the one payload older than 30 days');
select is((select array_agg(request_key order by request_key) from public.raw_payloads where id::text like 'f0000000%'),
  array['edge', 'new'], 'and keeps the rest, even one just inside the window');
select is((select raw_payload_id from public.posts where id = 'f0000000-0000-0000-0000-0000000000a1'), null,
  'the post made from it stays, without its payload');
select is((select string_agg(status || ' ' || items_out, ', ') from public.job_runs where job = 'retention'),
  'ok 1', 'the run is recorded');
select is(public.run_retention('2026-12-20 00:00Z'), 0, 'running it again deletes nothing');

-- A failure is recorded, never silent (R3), and deletes nothing.
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'disk on fire'; end $$;
create trigger refuse before delete on public.raw_payloads for each row execute function pg_temp.refuse();
select is(public.run_retention('2027-12-20 00:00Z'), 0, 'a failed run deletes nothing');
select is((select string_agg(status || ' ' || error, ', ') from public.job_runs where job = 'retention' and status <> 'ok'),
  'failed disk on fire', 'and its run says why');
drop trigger refuse on public.raw_payloads;

set local role authenticated;
select throws_like($$select public.run_retention()$$, '%permission denied%', 'clients cannot run it');
reset role;
select is((select schedule from cron.job where jobname = 'retention'), '0 3 * * *', 'it runs daily at 03:00 UTC');

select * from finish();
rollback;
