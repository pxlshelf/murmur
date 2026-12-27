-- T-043: feed_counts gives a member each of their feeds with its 7-day inbox and Review counts,
-- a feed with nothing as zeros; nothing for another workspace; anonymous callers get nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.topics (id, workspace_id, kind, name, keywords)
values ('ab000000-0000-0000-0000-000000000001', (select id from public.workspaces where name = 'Workspace A'), 'brand', 'Feeds', '{kestrel}');
insert into public.topic_sources (workspace_id, topic_id, source, config, enabled)
select workspace_id, id, 'rss', c::jsonb, true from public.topics,
  unnest(array['{"url": "https://a.example/feed"}', '{"url": "https://quiet.example/feed"}']) c
where id = 'ab000000-0000-0000-0000-000000000001';
insert into public.raw_payloads (id, source, request_key, content_hash, payload) values
  ('ab000000-0000-0000-0000-000000000011', 'rss', 'https://a.example/feed', 'h1', '{}'),
  ('ab000000-0000-0000-0000-000000000012', 'rss', 'https://quiet.example/feed', 'h2', '{}');
insert into public.posts (id, source, external_id, title, raw_payload_id) values
  ('ab000000-0000-0000-0000-000000000021', 'rss', 'f-review', 'review', 'ab000000-0000-0000-0000-000000000011'),
  ('ab000000-0000-0000-0000-000000000022', 'rss', 'f-fyi', 'fyi', 'ab000000-0000-0000-0000-000000000011'),
  ('ab000000-0000-0000-0000-000000000023', 'rss', 'f-old', 'old', 'ab000000-0000-0000-0000-000000000011'),
  ('ab000000-0000-0000-0000-000000000024', 'rss', 'f-unscored', 'unscored', 'ab000000-0000-0000-0000-000000000011');
insert into public.topic_posts (workspace_id, topic_id, post_id, bucket, matched_at)
select workspace_id, id, p, b, m from public.topics,
  (values ('ab000000-0000-0000-0000-000000000021'::uuid, 'review', now()), ('ab000000-0000-0000-0000-000000000022'::uuid, 'fyi', now()),
    ('ab000000-0000-0000-0000-000000000023'::uuid, 'act_now', now() - interval '8 days'), ('ab000000-0000-0000-0000-000000000024'::uuid, null, now())) v(p, b, m)
where id = 'ab000000-0000-0000-0000-000000000001';

select set_config('t.ws_b', (select id::text from public.workspaces where name = 'Workspace B'), true),
  set_config('t.ws_a', (select id::text from public.workspaces where name = 'Workspace A'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select results_eq($$select url, inbox, review from public.feed_counts(current_setting('t.ws_a')::uuid)
    where topic_id = 'ab000000-0000-0000-0000-000000000001' order by url$$,
  $$values ('https://a.example/feed', 2::bigint, 1::bigint), ('https://quiet.example/feed', 0::bigint, 0::bigint)$$,
  'each feed counts its last 7 days in the inbox and at Review or higher; a quiet feed shows zeros');
select is((select count(*) from public.feed_counts(current_setting('t.ws_b')::uuid)), 0::bigint, 'nothing of a workspace they are not in');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select is((select count(*) from public.feed_counts(current_setting('t.ws_a')::uuid)), 0::bigint, 'another workspace''s member gets nothing');
reset role;

set local role anon;
select throws_ok($$select * from public.feed_counts(gen_random_uuid())$$, '42501', null, 'anonymous callers get nothing');

select * from finish();
rollback;
