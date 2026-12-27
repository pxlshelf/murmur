-- REQ-032 and R8 for the database side of AI labels: which topic posts are sent, the spend so far
-- today, that sending twice stores once, and that a good label puts its post back in the score queue.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.posts (id, source, external_id, title, published_at, stage) values
  ('f2000000-0000-0000-0000-000000000001', 'hn', 'l1', 'Supabase high', now() - interval '1 hour', 'deduped'),
  ('f2000000-0000-0000-0000-000000000002', 'hn', 'l2', 'Supabase low', now() - interval '1 hour', 'deduped'),
  ('f2000000-0000-0000-0000-000000000003', 'hn', 'l3', 'Supabase old match', now() - interval '1 hour', 'deduped');
insert into public.topic_posts (id, workspace_id, topic_id, post_id, published_at, matched_at, stage, status, score_total)
select ('f2000000-0000-0000-0000-0000000000a' || n)::uuid, t.workspace_id, t.id, p.id, p.published_at, m, 'scored', 'done', s
from public.topics t, (values
  (1, 'f2000000-0000-0000-0000-000000000001'::uuid, now(), 70),
  (2, 'f2000000-0000-0000-0000-000000000002'::uuid, now(), 30),
  (3, 'f2000000-0000-0000-0000-000000000003'::uuid, now() - interval '30 hours', 90)) as v (n, pid, m, s)
join public.posts p on p.id = v.pid
where t.name = 'Supabase';

create function pg_temp.mine() returns uuid[] language sql as $$
  select array_agg(id) from public.label_inputs(1000, 'label-v1') where id::text like 'f2%'
$$;
select is(pg_temp.mine(), array['f2000000-0000-0000-0000-0000000000a1', 'f2000000-0000-0000-0000-0000000000a2']::uuid[],
  'scored matches from the last 24 hours are sent, best rules score first');

create function pg_temp.send() returns int language sql as $$
  select public.save_label_requests('msgbatch_1', 'claude-haiku-5-5', 'label-v1', '[
    {"topic_post_id": "f2000000-0000-0000-0000-0000000000a1", "input_hash": "h1", "cost_usd": 0.0001},
    {"topic_post_id": "f2000000-0000-0000-0000-0000000000a2", "input_hash": "h2", "cost_usd": 0.0002}]')
$$;
select is(pg_temp.send(), 2, 'each request is stored');
select is(pg_temp.send(), 0, 'storing the same requests again adds nothing');
select is(pg_temp.mine(), null, 'a sent post is not sent again');
select ok((select topic_spent >= 0.0003 from public.label_inputs(1000, 'label-v2')
           where id = 'f2000000-0000-0000-0000-0000000000a1'), 'today''s spend counts the estimates sent');
select ok('msgbatch_1' in (select public.open_label_batches()), 'the batch is open');

select is(public.save_label_results('msgbatch_1', '[{"custom_id": "f2000000-0000-0000-0000-0000000000a1", "status": "succeeded",
  "output": {"aboutTopic": true, "intent": "buying", "sentiment": 0.2}, "confidence": 0.8,
  "input_tokens": 400, "output_tokens": 30, "cost_usd": 0.00003}]'), 1, 'the result is stored');
select is((select array_agg(status order by custom_id) from public.ai_labels where batch_id = 'msgbatch_1'),
  array['succeeded', 'errored'], 'a request missing from the results is marked errored, so the batch closes');
select is((select label->>'intent' from public.score_inputs(1000) where id = 'f2000000-0000-0000-0000-0000000000a1'), 'buying',
  'the labelled post is back in the score queue, with its label');

set local role authenticated;
select throws_like($$select public.label_inputs(1, 'label-v1')$$, '%permission denied%', 'signed-in users cannot read the label queue');

select * from finish();
rollback;
