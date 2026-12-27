-- TST-202: with a fixed clock, the retention job deletes exactly the payloads older than 7 days
-- (OD-15, changed 2026-12-27) and the gated posts older than 7 days that no Topic matched, keeps
-- every match and every post with feedback, and records its run.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

delete from public.job_runs where job = 'retention'; -- a local stack's daily run would count too

insert into public.job_runs (id, job, correlation_id) values ('f0000000-0000-0000-0000-000000000001', 'test', gen_random_uuid());
insert into public.raw_payloads (id, source, request_key, content_hash, fetched_at, payload, job_run_id) values
  ('f0000000-0000-0000-0000-00000000000a', 'hn', 'old', 'h1', '2026-12-12 23:59Z', '{}', 'f0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-00000000000b', 'hn', 'edge', 'h2', '2026-12-13 00:01Z', '{}', 'f0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-00000000000c', 'hn', 'new', 'h3', '2026-12-19 00:00Z', '{}', 'f0000000-0000-0000-0000-000000000001');
-- Made today (after the test clock), so only its payload can expire.
insert into public.posts (id, source, external_id, canonical_url, url_hash, raw_payload_id) values
  ('f0000000-0000-0000-0000-0000000000a1', 'hn', 'ret1', 'https://r.example/1', md5('https://r.example/1'), 'f0000000-0000-0000-0000-00000000000a');

-- Old gated posts (2026-12-01) in two stories: s1 holds only a never-matched one, s2 also a match.
insert into public.stories (id) values ('f0000000-0000-0000-0000-0000000000e1'), ('f0000000-0000-0000-0000-0000000000e2');
insert into public.posts (id, source, external_id, created_at, stage, status, story_id) values
  ('f0000000-0000-0000-0000-0000000000b1', 'hn', 'never', '2026-12-01Z', 'deduped', 'done', 'f0000000-0000-0000-0000-0000000000e1'),
  ('f0000000-0000-0000-0000-0000000000b2', 'hn', 'never-2', '2026-12-01Z', 'deduped', 'done', 'f0000000-0000-0000-0000-0000000000e2'),
  ('f0000000-0000-0000-0000-0000000000b3', 'hn', 'matched', '2026-12-01Z', 'deduped', 'done', 'f0000000-0000-0000-0000-0000000000e2'),
  ('f0000000-0000-0000-0000-0000000000b4', 'hn', 'unmatched', '2026-12-01Z', 'deduped', 'done', null),
  ('f0000000-0000-0000-0000-0000000000b5', 'hn', 'unmatched-feedback', '2026-12-01Z', 'deduped', 'done', null),
  ('f0000000-0000-0000-0000-0000000000b6', 'hn', 'not-gated', '2026-12-01Z', 'normalised', 'ready', null),
  ('f0000000-0000-0000-0000-0000000000b7', 'hn', 'fresh', '2026-12-19Z', 'deduped', 'done', null);
insert into public.topics (id, workspace_id, kind, name, keywords)
values ('f0000000-0000-0000-0000-0000000000c1', (select id from public.workspaces where name = 'Workspace A'), 'brand', 'Retention', '{kestrel}');
insert into public.topic_posts (id, workspace_id, topic_id, post_id, stage, status)
select v.id::uuid, t.workspace_id, t.id, v.post::uuid, v.stage, 'done'
from public.topics t, (values
  ('f0000000-0000-0000-0000-0000000000d3', 'f0000000-0000-0000-0000-0000000000b3', 'scored'),
  ('f0000000-0000-0000-0000-0000000000d4', 'f0000000-0000-0000-0000-0000000000b4', 'unmatched'),
  ('f0000000-0000-0000-0000-0000000000d5', 'f0000000-0000-0000-0000-0000000000b5', 'unmatched')) as v (id, post, stage)
where t.id = 'f0000000-0000-0000-0000-0000000000c1';
insert into public.feedback (workspace_id, topic_post_id, user_id, value)
select workspace_id, 'f0000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-00000000000a', 'useful'
from public.topics where id = 'f0000000-0000-0000-0000-0000000000c1';

-- The clock: 2026-12-20 00:00, so the cut is 2026-12-13 00:00.
select is(public.run_retention('2026-12-20 00:00Z'), 4, 'deletes 1 payload and 3 never-matched posts');
select is((select array_agg(request_key order by request_key) from public.raw_payloads where id::text like 'f0000000%'),
  array['edge', 'new'], 'keeps the payloads inside 7 days, even one just inside');
select is((select raw_payload_id from public.posts where id = 'f0000000-0000-0000-0000-0000000000a1'), null,
  'a post made from an expired payload stays, without its payload');
select is((select array_agg(external_id order by external_id) from public.posts where id::text like 'f0000000-0000-0000-0000-0000000000b%'),
  array['fresh', 'matched', 'not-gated', 'unmatched-feedback'],
  'old posts no Topic matched go; a match, one with feedback, one not yet gated and a fresh one stay');
select is((select array_agg(id::text) from public.stories where id::text like 'f0000000%'),
  array['f0000000-0000-0000-0000-0000000000e2'], 'a story left with no posts goes; one still holding a match stays');
select is((select count(*) from public.feedback where topic_post_id = 'f0000000-0000-0000-0000-0000000000d5'), 1::bigint, 'feedback is kept');
select is((select string_agg(status || ' ' || items_out, ', ') from public.job_runs where job = 'retention'),
  'ok 4', 'the run is recorded');
select is(public.run_retention('2026-12-20 00:00Z'), 0, 'running it again deletes nothing');

-- A failure is recorded, never silent (R3), and deletes nothing.
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'disk on fire'; end $$;
create trigger refuse before delete on public.raw_payloads for each row execute function pg_temp.refuse();
select is(public.run_retention('2027-12-20 00:00Z'), 0, 'a failed run deletes nothing');
select is((select count(*) from public.posts where id::text like 'f0000000-0000-0000-0000-0000000000b%'), 4::bigint, 'not even posts');
select is((select string_agg(status || ' ' || error, ', ') from public.job_runs where job = 'retention' and status <> 'ok'),
  'failed disk on fire', 'and its run says why');
drop trigger refuse on public.raw_payloads;

set local role authenticated;
select throws_like($$select public.run_retention()$$, '%permission denied%', 'clients cannot run it');
reset role;
select is((select schedule from cron.job where jobname = 'retention'), '0 3 * * *', 'it runs daily at 03:00 UTC');

select * from finish();
rollback;
