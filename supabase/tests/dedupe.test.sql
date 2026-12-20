-- REQ-027 and TST-190 for dedupe: the same link is one story; near-identical titles within 48 h
-- share a story; running it again changes nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

update public.posts set stage = 'deduped' where stage = 'normalised'; -- only this file's posts below

insert into public.posts (id, source, external_id, canonical_url, url_hash, title, published_at, stage) values
  -- the same blog post from HN and from its RSS feed
  ('d0000000-0000-0000-0000-000000000001', 'hn', 'd1', 'https://blog.example/launch', md5('https://blog.example/launch'),
    'We launched Postgres branching for everyone', '2026-12-18 10:00Z', 'normalised'),
  ('d0000000-0000-0000-0000-000000000002', 'rss', 'https://blog.example/launch', 'https://blog.example/launch', md5('https://blog.example/launch'),
    'Launch week: branching', '2026-12-18 11:00Z', 'normalised'),
  -- the same news under another link, a day later, with a near-identical title
  ('d0000000-0000-0000-0000-000000000003', 'rss', 'https://news.example/a', 'https://news.example/a', md5('https://news.example/a'),
    'We launched Postgres branching for everyone!', '2026-12-19 10:00Z', 'normalised'),
  -- the same title again, but 5 days later: a new story
  ('d0000000-0000-0000-0000-000000000004', 'rss', 'https://news.example/b', 'https://news.example/b', md5('https://news.example/b'),
    'We launched Postgres branching for everyone', '2026-12-23 10:00Z', 'normalised'),
  -- something else entirely
  ('d0000000-0000-0000-0000-000000000005', 'hn', 'd5', 'https://news.ycombinator.com/item?id=5', md5('https://news.ycombinator.com/item?id=5'),
    'Ask HN: What are you working on?', '2026-12-18 12:00Z', 'normalised');

select is(public.dedupe_posts(100), 5, 'every normalised post is deduped');
select is((select count(distinct story_id) from public.posts where id::text like 'd0000000%'), 3::bigint, 'five posts make three stories');
select is((select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000002'),
  (select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000001'), 'the same link from two sources is one story');
select is((select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000003'),
  (select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000001'), 'a near-identical title within 48 h joins the story');
select isnt((select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000004'),
  (select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000001'), 'the same title 5 days later is a new story');
select is((select post_count || ' ' || (first_post_id = 'd0000000-0000-0000-0000-000000000001') from public.stories s
  where s.id = (select story_id from public.posts where id = 'd0000000-0000-0000-0000-000000000001')),
  '3 true', 'the story counts its posts and keeps the first one');
select is((select count(*) from public.posts where id::text like 'd0000000%' and stage = 'deduped' and story_id is not null), 5::bigint,
  'each post is marked deduped');

-- TST-190: a second run finds nothing to do and rewrites nothing (ctid changes on any rewrite, even in this transaction).
create function pg_temp.snapshot() returns text language sql as $$
  select string_agg(id::text || ':' || ctid::text, ',' order by id) from (
    select id, ctid from public.posts where id::text like 'd0000000%'
    union all select id, ctid from public.stories where first_post_id::text like 'd0000000%') t
$$;
select set_config('t.before', pg_temp.snapshot(), true);
select is(public.dedupe_posts(100), 0, 'a second run has nothing to do');
select is(pg_temp.snapshot(), current_setting('t.before'), 'and rewrites no row');

set local role authenticated;
select throws_like($$select public.dedupe_posts(10)$$, '%permission denied%', 'signed-in users cannot run dedupe');

select * from finish();
rollback;
