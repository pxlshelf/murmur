-- TST-010 (R1, NFR-001): nobody reaches another workspace's rows, in any table.
-- As a@test (owner of A, not of B) and as a signed-out visitor, every table is tried with
-- select, insert, update and delete aimed at workspace B. All must touch zero rows.
-- The meta-tests fail when a table in `public` is missing from rls_tables below or has RLS off:
-- a new table must be added here, with which rows are A's, which are B's, and an update that
-- would change a row. A system table (a_rows null) must show signed-in users and visitors no rows.
-- A shared content table (posts and the like) has no workspace column: its A and B rows are fixed
-- rows linked only to A's or only to B's topic.
begin;
create extension if not exists pgtap with schema extensions;
select plan(179);

select set_config('t.a', (select id::text from public.workspaces where name = 'Workspace A'), true);
select set_config('t.b', (select id::text from public.workspaces where name = 'Workspace B'), true);

-- Every table needs rows in A and B, or "zero rows touched" proves nothing.
-- Fixed IDs: a0...0N belong to A, b0...0N to B (1 topic, 2 post, 3 story).
insert into public.workspace_invites (workspace_id, email, role, token_hash)
values (current_setting('t.a')::uuid, 'pa@test', 'member', sha256('pa')),
       (current_setting('t.b')::uuid, 'pb@test', 'member', sha256('pb'));
insert into public.job_runs (job, correlation_id) values ('rls-test', gen_random_uuid());
insert into public.feature_flags (key, enabled) values ('rls.test', true);
insert into public.topics (id, workspace_id, kind, name)
values ('a0000000-0000-0000-0000-000000000001', current_setting('t.a')::uuid, 'brand', 'Topic A'),
       ('b0000000-0000-0000-0000-000000000001', current_setting('t.b')::uuid, 'brand', 'Topic B');
insert into public.topic_sources (workspace_id, topic_id, source)
values (current_setting('t.a')::uuid, 'a0000000-0000-0000-0000-000000000001', 'hn'),
       (current_setting('t.b')::uuid, 'b0000000-0000-0000-0000-000000000001', 'hn');
insert into public.raw_payloads (source, request_key, content_hash, payload) values ('hn', 'rls', 'h', '{}');
insert into public.source_state (source) values ('hn');
insert into public.job_locks (job, holder, locked_until) values ('rls', gen_random_uuid(), now());
insert into public.ops_alerts (key) values ('rls');
insert into public.posts (id, source, external_id)
values ('a0000000-0000-0000-0000-000000000002', 'hn', 'rls-a'), ('b0000000-0000-0000-0000-000000000002', 'hn', 'rls-b');
insert into public.stories (id, first_post_id)
values ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002'),
       ('b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002');
update public.posts set story_id = case id when 'a0000000-0000-0000-0000-000000000002' then 'a0000000-0000-0000-0000-000000000003'::uuid
  else 'b0000000-0000-0000-0000-000000000003'::uuid end;
insert into public.post_engagement (post_id, likes)
values ('a0000000-0000-0000-0000-000000000002', 1), ('b0000000-0000-0000-0000-000000000002', 1);
insert into public.topic_posts (workspace_id, topic_id, post_id)
values (current_setting('t.a')::uuid, 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002'),
       (current_setting('t.b')::uuid, 'b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002');
insert into public.scores (workspace_id, topic_post_id, scoring_version, signals, inputs, inputs_hash, total, bucket, rules_only)
select workspace_id, id, 'v1', '{}', '{}', 'rls', 50, 'review', true from public.topic_posts
where topic_id in ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');
insert into public.ai_labels (workspace_id, topic_post_id, model, prompt_version, status, input_hash, batch_id, custom_id, cost_usd)
select workspace_id, id, 'm', 'v', 'submitted', 'rls', 'rls', id::text, 0 from public.topic_posts
where topic_id in ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');
insert into public.feedback (workspace_id, topic_post_id, user_id, value)
select workspace_id, id, case when topic_id = 'a0000000-0000-0000-0000-000000000001' then '00000000-0000-0000-0000-00000000000a'::uuid
  else '00000000-0000-0000-0000-00000000000b'::uuid end, 'useful' from public.topic_posts
where topic_id in ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');

create function pg_temp.ws(ws_col text, setting text) returns text language sql as $$
  select format('%I = %L', ws_col, current_setting(setting));
$$;
create temp table rls_tables (tbl text primary key, a_rows text, b_rows text not null, change text not null);
insert into rls_tables values
  ('workspaces', pg_temp.ws('id', 't.a'), pg_temp.ws('id', 't.b'), 'name = name || ''!'''),
  ('workspace_members', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'),
    'role = case role when ''owner'' then ''member'' else ''owner'' end'),
  ('workspace_invites', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'email = ''x'' || email'),
  ('audit_log', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'action = ''x'''),
  ('job_runs', null, 'true', 'status = ''ok'''),
  ('feature_flags', null, 'true', 'enabled = not enabled'),
  ('topics', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'name = name || ''!'''),
  ('topic_sources', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'enabled = not enabled'),
  ('topic_posts', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'attempts = attempts + 1'),
  ('scores', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'total = 0'),
  ('ai_labels', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'status = ''invalid'''),
  ('feedback', pg_temp.ws('workspace_id', 't.a'), pg_temp.ws('workspace_id', 't.b'), 'value = ''not_useful'''),
  ('posts', 'id = ''a0000000-0000-0000-0000-000000000002''', 'id = ''b0000000-0000-0000-0000-000000000002''', 'title = ''x'''),
  ('post_engagement', 'post_id = ''a0000000-0000-0000-0000-000000000002''',
    'post_id = ''b0000000-0000-0000-0000-000000000002''', 'likes = likes + 1'),
  ('stories', 'id = ''a0000000-0000-0000-0000-000000000003''', 'id = ''b0000000-0000-0000-0000-000000000003''', 'title = ''x'''),
  ('raw_payloads', null, 'true', 'request_key = ''x'''),
  ('source_state', null, 'true', 'breaker = ''open'''),
  ('job_locks', null, 'true', 'locked_until = now()'),
  ('ops_alerts', null, 'true', 'sent_at = now()');

-- Runs one statement as a user (a uuid) or signed out (null). Returns the rows it touched,
-- or -1 when Postgres refused it (permission denied, an RLS check, or a key into another workspace).
create function pg_temp.act(who text, stmt text) returns bigint language plpgsql as $$
declare
  n bigint;
begin
  perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
  perform set_config('request.jwt.claims', coalesce(json_build_object('sub', who)::text, ''), true);
  begin
    execute stmt;
    get diagnostics n = row_count;
  exception when insufficient_privilege or foreign_key_violation then
    n := -1;
  end;
  perform set_config('role', 'postgres', true);
  return n;
end;
$$;

-- The meta-tests.
select set_eq($$select tablename::text from pg_tables where schemaname = 'public'$$,
  $$select tbl from rls_tables$$, 'every table in public is in the RLS suite');
select is_empty($$select tablename from pg_tables where schemaname = 'public' and not rowsecurity$$,
  'every table in public has RLS on');

-- Control: a@test does see A's rows, so the zeros below come from RLS, not a broken harness.
select ok(pg_temp.act('00000000-0000-0000-0000-00000000000a',
    format('select 1 from public.%I where %s', tbl, a_rows)) > 0,
  format('a@test sees its own rows in %s', tbl))
from rls_tables where a_rows is not null order by tbl;

-- 120 checks: 15 tables x 2 people x select, insert, update, delete against workspace B.
select ok(pg_temp.act(who, format(op, tbl, b_rows, change)) <= 0,
  format('%s cannot %s workspace B rows in %s', label, verb, tbl))
from rls_tables
cross join (values ('00000000-0000-0000-0000-00000000000a', 'a@test'), (null, 'signed-out')) as people (who, label)
cross join (values
  ('read', 'select 1 from public.%1$I where %2$s'),
  ('add', 'insert into public.%1$I default values'),
  ('change', 'update public.%1$I set %3$s where %2$s'),
  ('delete', 'delete from public.%1$I where %2$s')
) as ops (verb, op)
order by tbl, label, verb;

-- Functions called with B's IDs by a@test are refused (-1) or find nothing (0).
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select public.invite_member(%L, %L)', current_setting('t.b'), 'z@test')), -1::bigint,
  'a@test cannot invite into B');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select public.remove_member(%L, %L)', current_setting('t.b'), '00000000-0000-0000-0000-00000000000b')), -1::bigint,
  'a@test cannot remove B''s owner');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select public.set_member_role(%L, %L, %L)', current_setting('t.b'), '00000000-0000-0000-0000-00000000000b', 'member')), -1::bigint,
  'a@test cannot change roles in B');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select 1 where public.is_member(%L)', current_setting('t.b'))), 0::bigint,
  'is_member says a@test is not in B');

select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select * from public.workspace_people(%L)', current_setting('t.b'))), 0::bigint,
  'a@test cannot list B''s people');
select is(pg_temp.act(null,
  format('select * from public.workspace_people(%L)', current_setting('t.a'))), -1::bigint,
  'signed-out cannot list anyone');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('select * from public.workspace_people(%L)', current_setting('t.a'))), 2::bigint,
  'a@test lists A''s two people (control)');

-- Writes aimed at B through the columns members may set.
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('insert into public.topics (workspace_id, kind, name) values (%L, ''brand'', ''x'')', current_setting('t.b'))), -1::bigint,
  'a@test cannot add a topic to B');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('insert into public.topic_sources (workspace_id, topic_id, source) values (%L, ''b0000000-0000-0000-0000-000000000001'', ''rss'')',
    current_setting('t.a'))), -1::bigint,
  'a@test cannot hang a source in A on B''s topic');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('update public.topics set workspace_id = %L where id = ''a0000000-0000-0000-0000-000000000001''', current_setting('t.b'))), -1::bigint,
  'a@test cannot move its topic into B');
select is(pg_temp.act('00000000-0000-0000-0000-00000000000a',
  format('insert into public.topics (workspace_id, kind, name) values (%L, ''niche'', ''x'')', current_setting('t.a'))), 1::bigint,
  'a@test can add a topic to A (control)');

-- And B is untouched after all of it.
select is((select count(*)::int from public.workspace_members where workspace_id = current_setting('t.b')::uuid
  and user_id = '00000000-0000-0000-0000-00000000000b' and role = 'owner'), 1, 'b@test is still the owner of B');

select * from finish();
rollback;
