-- REQ-030, REQ-031 and TST-090 for scoring's database side: what score_inputs reads (deleted
-- Topics left out, Reach and Speed only from a 200-post baseline), scores saved once, and the
-- inbox columns set. The rules are tested in core/domain/score.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

update public.topic_posts set status = 'done' where stage = 'matched'; -- only this file's below
insert into public.topics (id, workspace_id, kind, name, keywords, deleted_at)
select 'f0000000-0000-0000-0000-00000000000d', workspace_id, 'brand', 'Gone', '{supabase}', now()
from public.topics where name = 'Supabase';
insert into public.posts (id, source, external_id, title, published_at, stage) values
  ('f0000000-0000-0000-0000-000000000001', 'hn', 'f1', 'Supabase is slow today', now() - interval '2 hours', 'deduped'),
  ('f0000000-0000-0000-0000-000000000002', 'hn', 'f2', 'Supabase news', now() - interval '2 hours', 'deduped');
insert into public.post_engagement (post_id, likes, comments) values ('f0000000-0000-0000-0000-000000000001', 140, 10);
insert into public.topic_posts (id, workspace_id, topic_id, post_id, published_at)
select 'f0000000-0000-0000-0000-0000000000a1', workspace_id, id, 'f0000000-0000-0000-0000-000000000001', now() - interval '2 hours'
from public.topics where name = 'Supabase';
insert into public.topic_posts (id, workspace_id, topic_id, post_id)
select 'f0000000-0000-0000-0000-0000000000a2', workspace_id, id, 'f0000000-0000-0000-0000-000000000002'
from public.topics where id = 'f0000000-0000-0000-0000-00000000000d';

select is((select array_agg(id) from public.score_inputs(10)), array['f0000000-0000-0000-0000-0000000000a1']::uuid[],
  'matched topic posts wait for scoring; a deleted Topic''s do not');
select ok((select age_hours between 1.9 and 2.1 and replies = 10 from public.score_inputs(10)), 'with the post''s age and replies');
select ok((select reach is null and speed is null from public.score_inputs(10)), 'Reach and Speed are not available under 200 posts');

-- A baseline: 200 HN posts an hour old with engagement 1 to 200 (so velocity 1 to 200 per hour).
insert into public.posts (source, external_id, published_at)
select 'hn', 'base' || i, now() - interval '1 hour' from generate_series(1, 200) i;
insert into public.post_engagement (post_id, likes)
select p.id, substr(p.external_id, 5)::int from public.posts p where p.external_id like 'base%';
-- f1 has engagement 150 (149 of the 200 are lower: 149 ÷ 200) and velocity 75 an hour (74 lower: 74 ÷ 200).
select is((select round(reach::numeric, 3) from public.score_inputs(10)), 0.745, 'Reach is the percentile rank of engagement');
select is((select round(speed::numeric, 3) from public.score_inputs(10)), 0.370, 'Speed is the percentile rank of velocity among posts of a similar age');

create function pg_temp.save(total int, bucket text) returns int language sql as $$
  select public.save_scores(jsonb_build_array(jsonb_build_object('topic_post_id', 'f0000000-0000-0000-0000-0000000000a1',
    'scoring_version', 'v1', 'signals', '{}'::jsonb, 'inputs', '{}'::jsonb, 'inputs_hash', 'h-' || total,
    'total', total, 'bucket', bucket, 'rules_only', true)))
$$;
select is(pg_temp.save(60, 'review'), 1, 'a score is saved');
select ok((select score_total = 60 and bucket = 'review' and stage = 'scored' and status = 'done' and inbox_at is not null
  and current_score_id is not null from public.topic_posts where id = 'f0000000-0000-0000-0000-0000000000a1'),
  'and becomes the topic post''s current score; Review enters the inbox');

-- TST-090: the same inputs again add no row.
select pg_temp.save(60, 'review');
select is((select count(*) from public.scores where topic_post_id = 'f0000000-0000-0000-0000-0000000000a1'), 1::bigint,
  'saving the same score again adds nothing');
select is((select count(*) from public.score_inputs(10)), 0::bigint, 'scored posts leave the queue');

set local role authenticated;
select throws_like($$select public.score_inputs(1)$$, '%permission denied%', 'signed-in users cannot read the score queue');

select * from finish();
rollback;
