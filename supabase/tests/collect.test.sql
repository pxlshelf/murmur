-- TST-191 (one run at a time, disjoint leases) and the database half of TST-192 (dead letters,
-- replay with an audit row). The concurrent-claim half of TST-191 is core/pipeline/collect.db.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

select set_config('t.a', (select id::text from public.workspaces where name = 'Workspace A'), true);
update public.topic_sources set enabled = false; -- only this file's pairs below are due
insert into public.topics (id, workspace_id, kind, name, keywords, competitors)
values ('c0000000-0000-0000-0000-000000000001', current_setting('t.a')::uuid, 'brand', 'Live', '{supabase}', '{neon}'),
       ('c0000000-0000-0000-0000-000000000002', current_setting('t.a')::uuid, 'brand', 'Gone', '{x}', '{}');
update public.topics set deleted_at = now() where id = 'c0000000-0000-0000-0000-000000000002';
insert into public.topic_sources (id, workspace_id, topic_id, source, config, enabled, status, next_collect_at) values
  ('c1000000-0000-0000-0000-000000000001', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000001', 'hn', '{}', true, 'ready', now() - interval '1 min'),
  ('c1000000-0000-0000-0000-000000000002', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000001', 'rss', '{"url":"https://a.example/feed"}', true, 'ready', now() - interval '2 min'),
  ('c1000000-0000-0000-0000-000000000003', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000001', 'rss', '{"url":"https://b.example/feed"}', true, 'ready', now() + interval '1 hour'),
  ('c1000000-0000-0000-0000-000000000004', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000001', 'rss', '{"url":"https://c.example/feed"}', false, 'ready', now() - interval '1 min'),
  ('c1000000-0000-0000-0000-000000000005', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000001', 'rss', '{"url":"https://d.example/feed"}', true, 'dead', now() - interval '1 min'),
  ('c1000000-0000-0000-0000-000000000006', current_setting('t.a')::uuid, 'c0000000-0000-0000-0000-000000000002', 'hn', '{}', true, 'ready', now() - interval '1 min');

-- Job lock: one holder at a time; an expired lock can be taken over; only the holder releases it.
select is(public.try_job_lock('collect', 'a1000000-0000-0000-0000-000000000001', 60), true, 'the first run takes the job lock');
select is(public.try_job_lock('collect', 'a1000000-0000-0000-0000-000000000002', 60), false, 'a second run is refused while it is held');
select public.release_job_lock('collect', 'a1000000-0000-0000-0000-000000000002');
select is(public.try_job_lock('collect', 'a1000000-0000-0000-0000-000000000002', 60), false, 'a run that does not hold it cannot release it');
update public.job_locks set locked_until = now() - interval '1 second' where job = 'collect';
select is(public.try_job_lock('collect', 'a1000000-0000-0000-0000-000000000002', 60), true, 'an expired lock is taken over');
select public.release_job_lock('collect', 'a1000000-0000-0000-0000-000000000002');
select is((select count(*) from public.job_locks where job = 'collect'), 0::bigint, 'the holder releases it');

-- Leases: due, enabled, ready pairs of live topics only; oldest first; never the same row twice.
select results_eq(
  $$select id from public.claim_topic_sources('a2000000-0000-0000-0000-000000000001', 1, 300)$$,
  $$values ('c1000000-0000-0000-0000-000000000002'::uuid)$$, 'the most overdue pair is claimed first');
select results_eq(
  $$select id from public.claim_topic_sources('a2000000-0000-0000-0000-000000000002', 10, 300)$$,
  $$values ('c1000000-0000-0000-0000-000000000001'::uuid)$$,
  'a second run gets only what is left: not leased, not future, not disabled, not dead, not a deleted topic');
select is((select count(*) from public.claim_topic_sources('a2000000-0000-0000-0000-000000000003', 10, 300)), 0::bigint,
  'nothing is left to claim');
select is((select locked_by from public.topic_sources where id = 'c1000000-0000-0000-0000-000000000001'),
  'a2000000-0000-0000-0000-000000000002'::uuid, 'the lease names its run');
update public.topic_sources set locked_until = now() - interval '1 second' where id = 'c1000000-0000-0000-0000-000000000001';
select results_eq(
  $$select id, terms from public.claim_topic_sources('a2000000-0000-0000-0000-000000000004', 10, 300)$$,
  $$values ('c1000000-0000-0000-0000-000000000001'::uuid, '{supabase,neon}'::text[])$$,
  'a crashed run''s expired lease is claimed again, with the topic''s keywords and competitors');

-- Replay of a dead pair: back to ready, attempts reset, and an audit row names the operator.
select public.replay_topic_source('c1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a');
select is((select status || ' ' || attempts from public.topic_sources where id = 'c1000000-0000-0000-0000-000000000005'),
  'ready 0', 'replay makes a dead pair ready again');
select is((select action || ' by ' || actor_user_id from public.audit_log where target_id = 'c1000000-0000-0000-0000-000000000005'),
  'collect.replayed by 00000000-0000-0000-0000-00000000000a', 'replay writes an audit row');
select throws_like($$select public.replay_topic_source('c1000000-0000-0000-0000-000000000001', null)$$,
  '%is not dead%', 'only a dead pair can be replayed');

-- Clients can't call any of it.
set local role authenticated;
select throws_like($$select public.claim_topic_sources(gen_random_uuid(), 10, 300)$$,
  '%permission denied%', 'signed-in users cannot claim work');
select throws_like($$select public.store_fetch(gen_random_uuid(), 'hn', 'k', now(), '{}', '[]')$$,
  '%permission denied%', 'signed-in users cannot write posts');

select * from finish();
rollback;
