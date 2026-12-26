-- T-041: preview_posts gives a member their own feeds' posts (matched or not) and their matched
-- posts; never another feed's or another workspace's; anonymous callers get nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.topics (id, workspace_id, kind, name, keywords)
values ('aa000000-0000-0000-0000-000000000001', (select id from public.workspaces where name = 'Workspace A'), 'brand', 'Preview', '{kestrel}');
insert into public.topic_sources (workspace_id, topic_id, source, config, enabled)
select workspace_id, id, 'rss', '{"url": "https://a.example/feed"}', true from public.topics where id = 'aa000000-0000-0000-0000-000000000001';
insert into public.raw_payloads (id, source, request_key, content_hash, payload) values
  ('aa000000-0000-0000-0000-000000000011', 'rss', 'https://a.example/feed', 'h1', '{}'),
  ('aa000000-0000-0000-0000-000000000012', 'rss', 'https://other.example/feed', 'h2', '{}');
insert into public.posts (id, source, external_id, title, raw_payload_id) values
  ('aa000000-0000-0000-0000-000000000021', 'rss', 'p-own-feed', 'own feed, unmatched', 'aa000000-0000-0000-0000-000000000011'),
  ('aa000000-0000-0000-0000-000000000022', 'rss', 'p-other-feed', 'another feed', 'aa000000-0000-0000-0000-000000000012'),
  ('aa000000-0000-0000-0000-000000000023', 'hn', 'p-matched', 'matched in A', null),
  ('aa000000-0000-0000-0000-000000000024', 'hn', 'p-unmatched', 'fetched for someone else', null);
insert into public.topic_posts (workspace_id, topic_id, post_id)
select workspace_id, id, 'aa000000-0000-0000-0000-000000000023' from public.topics where id = 'aa000000-0000-0000-0000-000000000001';

select set_config('t.ws_a', (select id::text from public.workspaces where name = 'Workspace A'), true),
  set_config('t.ws_b', (select id::text from public.workspaces where name = 'Workspace B'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select is((select array_agg(title order by title) from public.preview_posts(current_setting('t.ws_a')::uuid)),
  array['matched in A', 'own feed, unmatched'], 'a member sees their feeds'' posts and their matches, nothing else');
select is((select count(*) from public.preview_posts(current_setting('t.ws_b')::uuid)), 0::bigint,
  'and nothing of a workspace they are not in');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select is((select count(*) from public.preview_posts('00000000-0000-0000-0000-000000000000'::uuid)), 0::bigint, 'an unknown workspace gives nothing');
reset role;

set local role anon;
select throws_ok($$select * from public.preview_posts(gen_random_uuid())$$, '42501', null, 'anonymous callers get nothing');

select * from finish();
rollback;
