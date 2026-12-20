-- REQ-028 and TST-190 for the gate's database side: matches become topic posts once, gated posts
-- leave the queue, and clients can't call it. The rules are tested in core/domain/gate.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

update public.posts set status = 'done' where stage = 'deduped'; -- only this file's posts below
insert into public.posts (id, source, external_id, canonical_url, url_hash, title, published_at, stage) values
  ('e0000000-0000-0000-0000-000000000001', 'hn', 'e1', 'https://e.example/1', md5('https://e.example/1'), 'Supabase', '2026-12-18 10:00Z', 'deduped'),
  ('e0000000-0000-0000-0000-000000000002', 'hn', 'e2', 'https://e.example/2', md5('https://e.example/2'), 'Other', '2026-12-18 11:00Z', 'deduped');

select is((select array_agg(id order by id) from public.posts_to_gate(10)),
  array['e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002']::uuid[], 'deduped posts wait for the gate');

create function pg_temp.save() returns int language sql as $$
  select public.save_gate(array['e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002']::uuid[],
    jsonb_build_array(jsonb_build_object('post_id', 'e0000000-0000-0000-0000-000000000001',
      'topic_id', t.id, 'workspace_id', t.workspace_id)))
  from public.topics t where t.name = 'Supabase'
$$;
select is(pg_temp.save(), 1, 'a match becomes a topic post');
select is((select published_at from public.topic_posts where post_id = 'e0000000-0000-0000-0000-000000000001'),
  '2026-12-18 10:00Z'::timestamptz, 'with the post''s time, for inbox order');
select is((select count(*) from public.posts_to_gate(10)), 0::bigint, 'gated posts, matched or not, leave the queue');

-- TST-190: saving again adds nothing and rewrites nothing.
select set_config('t.before', (select string_agg(ctid::text, ',') from public.topic_posts where post_id::text like 'e0000000%'), true);
select is(pg_temp.save(), 0, 'saving again adds nothing');
select is((select string_agg(ctid::text, ',') from public.topic_posts where post_id::text like 'e0000000%'),
  current_setting('t.before'), 'and rewrites nothing');

set local role authenticated;
select throws_like($$select public.posts_to_gate(1)$$, '%permission denied%', 'signed-in users cannot read the gate queue');

select * from finish();
rollback;
