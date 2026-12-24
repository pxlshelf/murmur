-- T-025: the freshness SLI with a fixed clock (TST-040) and each symptom in ops_problems().
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- A clean slate inside this transaction: no runs, no breakers, no dead letters, no matches.
delete from public.job_runs;
delete from public.source_state;
update public.topic_sources set status = 'ready' where status = 'dead';
delete from public.topic_posts;
select set_config('t.canary', (select t.id::text from public.topics t join public.workspaces w on w.id = t.workspace_id where w.is_system), true);
update public.topics set created_at = '2026-12-24 00:00Z' where id = current_setting('t.canary')::uuid;

create function pg_temp.matched(n int, published timestamptz, matched timestamptz) returns void language sql as $$
  with p as (
    insert into public.posts (source, external_id, published_at)
    select 'hn', 'canary-test-' || gen_random_uuid(), published from generate_series(1, n) returning id, published_at
  )
  insert into public.topic_posts (workspace_id, topic_id, post_id, matched_at, published_at)
  select t.workspace_id, t.id, p.id, matched, p.published_at from p, public.topics t where t.id = current_setting('t.canary')::uuid
$$;

select is((select count(*)::int from public.workspaces w join public.workspace_members m on m.workspace_id = w.id where w.is_system), 0,
  'the canary workspace has no members, so no user can see it');
select is((select array_agg(key) from public.ops_problems('2026-12-24 12:00Z')), array['canary_stale'],
  'a canary Topic older than 3 h with no match in 3 h is stale; nothing else is wrong');
select is((select count(*)::int from public.ops_problems('2026-12-24 02:00Z')), 0, 'a canary under 3 h old is not stale yet');

-- 19 posts 10 min late and 1 post 4 h late: p95 = 10 min + 0.05 × 230 min = 21.5 min.
select pg_temp.matched(19, '2026-12-24 11:20Z', '2026-12-24 11:30Z');
select pg_temp.matched(1, '2026-12-24 07:30Z', '2026-12-24 11:30Z');
select pg_temp.matched(1, '2026-12-23 08:00Z', '2026-12-24 11:30Z'); -- published before the Topic existed: backfill
select results_eq($$select source, p95, posts from public.freshness_p95('2026-12-24 10:00Z', '2026-12-24 12:00Z')$$,
  $$values ('hn', interval '21 minutes 30 seconds', 20::bigint)$$, 'freshness p95 per source, backfill left out');
select is((select count(*)::int from public.ops_problems('2026-12-24 12:00Z')), 0, 'fresh matches: the canary is fine');

select pg_temp.matched(5, '2026-12-24 06:00Z', '2026-12-24 11:30Z'); -- 5.5 h late
select is((select message from public.ops_problems('2026-12-24 12:00Z') where key = 'freshness:hn'),
  'hn posts arrive late: p95 05:30:00 over the last 2 h (target under 3 h). See RB-01.', 'a p95 over 3 h is a freshness problem');
delete from public.topic_posts where matched_at = '2026-12-24 11:30Z' and published_at = '2026-12-24 06:00Z';

insert into public.source_state (source, breaker, opened_at) values ('hn', 'open', '2026-12-24 11:45Z');
select is((select count(*)::int from public.ops_problems('2026-12-24 12:00Z') where key = 'source_down:hn'), 0,
  'a breaker open for 15 min is not an alert yet');
select is((select count(*)::int from public.ops_problems('2026-12-24 12:20Z') where key = 'source_down:hn'), 1,
  'after 30 min it is');

update public.topic_sources set status = 'dead' where topic_id = current_setting('t.canary')::uuid;
select is((select message from public.ops_problems('2026-12-24 12:00Z') where key = 'dead_letters'),
  '1 dead letters at /ops/dead-letters. See RB-02.', 'any dead letter is a problem');

set local role authenticated;
select throws_ok('select * from public.ops_problems()', '42501', null, 'signed-in users cannot list problems');
select throws_ok($$select * from public.freshness_p95(now() - interval '1 hour')$$, '42501', null, 'nor read freshness');
reset role;

select * from finish();
rollback;
