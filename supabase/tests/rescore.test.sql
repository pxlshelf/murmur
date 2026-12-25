-- REQ-029 for the database side of re-scoring: which posts the engagement job refreshes, how
-- their topic posts go back in the score queue, and that an unchanged total stores no new row.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

update public.topic_posts set status = 'done' where stage = 'matched'; -- only this file's below
insert into public.posts (id, source, external_id, title, published_at, stage) values
  ('f1000000-0000-0000-0000-000000000001', 'hn', 'r1', 'Supabase young', now() - interval '3 hours', 'deduped'),
  ('f1000000-0000-0000-0000-000000000002', 'hn', 'r2', 'Supabase old', now() - interval '30 hours', 'deduped'),
  ('f1000000-0000-0000-0000-000000000003', 'hn', 'r3', 'Supabase just seen', now() - interval '3 hours', 'deduped');
insert into public.post_engagement (post_id, observed_at, likes) values
  ('f1000000-0000-0000-0000-000000000001', now() - interval '2 hours', 5),
  ('f1000000-0000-0000-0000-000000000002', now() - interval '2 hours', 5),
  ('f1000000-0000-0000-0000-000000000003', now() - interval '10 minutes', 5);
insert into public.topic_posts (id, workspace_id, topic_id, post_id, published_at, stage, status)
select ('f1000000-0000-0000-0000-0000000000a' || n)::uuid, t.workspace_id, t.id, p.id, p.published_at, 'scored', 'done'
from public.topics t, (values (1, 'f1000000-0000-0000-0000-000000000001'::uuid), (2, 'f1000000-0000-0000-0000-000000000002'::uuid),
  (3, 'f1000000-0000-0000-0000-000000000003'::uuid)) as v (n, pid)
join public.posts p on p.id = v.pid
where t.name = 'Supabase';

select is((select array_agg(external_id) from public.posts_to_refresh(10) where external_id like 'r%'), array['r1'],
  'only matched posts under 24 h whose engagement is over 50 minutes old are refreshed');

select is(public.queue_rescores(array['f1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002']::uuid[]), 1,
  'a young scored post goes back in the queue; an old one does not');
select is((select stage || '/' || status from public.topic_posts where id = 'f1000000-0000-0000-0000-0000000000a1'), 'matched/ready',
  'ready to be scored again');

create function pg_temp.save(total int, hash text) returns int language sql as $$
  select public.save_scores(jsonb_build_array(jsonb_build_object('topic_post_id', 'f1000000-0000-0000-0000-0000000000a1',
    'scoring_version', 'v1', 'signals', '{}'::jsonb, 'inputs', '{}'::jsonb, 'inputs_hash', hash,
    'total', total, 'bucket', case when total >= 50 then 'review' else 'fyi' end, 'rules_only', true)))
$$;
select pg_temp.save(40, 'a');
select public.queue_rescores(array['f1000000-0000-0000-0000-000000000001']::uuid[]);
select is(pg_temp.save(40, 'b'), 1, 'a re-score with the same total still leaves the queue');
select is((select count(*) from public.scores where topic_post_id = 'f1000000-0000-0000-0000-0000000000a1'), 1::bigint,
  'but stores no new row');
select is((select stage from public.topic_posts where id = 'f1000000-0000-0000-0000-0000000000a1'), 'scored', 'and is scored');

select public.queue_rescores(array['f1000000-0000-0000-0000-000000000001']::uuid[]);
select pg_temp.save(62, 'c');
select is((select count(*) from public.scores where topic_post_id = 'f1000000-0000-0000-0000-0000000000a1'), 2::bigint,
  'a changed total is a new score row');
select ok((select bucket = 'review' and score_total = 62 and inbox_at is not null
  from public.topic_posts where id = 'f1000000-0000-0000-0000-0000000000a1'), 'and moves the post into Review and the inbox');

set local role authenticated;
select throws_like($$select public.queue_rescores(array[]::uuid[])$$, '%permission denied%', 'signed-in users cannot queue re-scores');

select * from finish();
rollback;
