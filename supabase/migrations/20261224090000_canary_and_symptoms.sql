-- T-025: the canary, the freshness SLI and the symptom alerts (operations.md "Monitoring and
-- alerts"). ops_problems() lists every open problem; the watchdog posts each new one once.

-- The canary (REQ-111): a system workspace with no members, so no user ever sees it, and one HN
-- Topic on a term HN mentions every hour. Its matches prove collect → process works end to end.
-- A migration, not seed.sql: the seed never reaches murmur-dev.
with w as (
  insert into public.workspaces (name, is_system) values ('Canary', true) returning id
), t as (
  insert into public.topics (workspace_id, kind, name, keywords)
  select id, 'niche', 'Canary', '{github}' from w returning id, workspace_id
)
insert into public.topic_sources (workspace_id, topic_id, source) select workspace_id, id, 'hn' from t;

-- Freshness (R4, NFR-004): p95 of how late posts arrive, per source, for posts matched in a window.
-- shortcut: measured to matched_at; R4 is measured to inbox_at, switch when Phase 3 adds it.
create function public.freshness_p95(p_since timestamptz, p_until timestamptz default now())
returns table (source text, p95 interval, posts bigint)
language sql stable set search_path = '' as $$
  select p.source, percentile_cont(0.95) within group (order by tp.matched_at - p.published_at), count(*)
  from public.topic_posts tp
  join public.posts p on p.id = tp.post_id
  join public.topics t on t.id = tp.topic_id
  where tp.matched_at >= p_since and tp.matched_at < p_until
    and p.published_at >= t.created_at -- a new Topic's backfill of older posts isn't late
  group by p.source
$$;

-- Every open operator problem, one row each: key (what ops_alerts remembers) and the Slack text.
create function public.ops_problems(p_now timestamptz default now())
returns table (key text, message text)
language sql stable set search_path = '' as $$
  select 'job_silent:' || job,
    format('the %s job has not succeeded since %s. See RB-09.', job, coalesce(last_ok::text, 'it was set up'))
  from public.silent_jobs(p_now)
  union all
  select 'source_down:' || source, format('%s has been down since %s. See RB-01.', source, opened_at)
  from public.source_state where breaker <> 'closed' and opened_at < p_now - interval '30 minutes'
  union all
  -- Any dead letter, not "> 20 an hour": today only collect pairs can die, a handful at most.
  select 'dead_letters', format('%s dead letters at /ops/dead-letters. See RB-02.', count(*))
  from public.v_dead_letters having count(*) > 0
  union all
  select 'freshness:' || source,
    format('%s posts arrive late: p95 %s over the last 2 h (target under 3 h). See RB-01.', source, date_trunc('minute', p95))
  from public.freshness_p95(p_now - interval '2 hours', p_now) where p95 > interval '3 hours'
  union all
  select 'canary_stale', 'the canary Topic has matched no post in 3 h. See RB-01.'
  from public.topics t join public.workspaces w on w.id = t.workspace_id
  where w.is_system and t.created_at < p_now - interval '3 hours'
    and not exists (select 1 from public.topic_posts tp where tp.topic_id = t.id and tp.matched_at > p_now - interval '3 hours')
  union all
  -- 500 MB is the Supabase Free database limit (ADR-021).
  select 'db_size', format('the database is %s, over 70%% of the 500 MB limit. See RB-08.', pg_size_pretty(pg_database_size(current_database())))
  where pg_database_size(current_database()) > 0.7 * 500 * 1024 * 1024
$$;

revoke execute on function public.freshness_p95(timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.ops_problems(timestamptz) from public, anon, authenticated;
grant execute on function public.freshness_p95(timestamptz, timestamptz) to service_role;
grant execute on function public.ops_problems(timestamptz) to service_role;
