-- T-033: re-score during the first 24 hours (REQ-029). The hourly `engagement` job refreshes the
-- engagement of young posts and puts their topic posts back in the score queue; `process` scores
-- them again. A re-score whose total is unchanged stores no new row (the history stays readable,
-- and the 500 MB Free database isn't spent on identical scores).

-- Young HN posts that some live Topic matched and whose engagement is over 50 minutes old, oldest
-- observation first. Only posts with an observation at all: HN comments report no engagement.
create function public.posts_to_refresh(p_limit int, p_now timestamptz default now())
returns table (id uuid, external_id text)
language sql stable set search_path = '' as $$
  select p.id, p.external_id
  from public.posts p
  cross join lateral (select max(e.observed_at) as last from public.post_engagement e where e.post_id = p.id) o
  where p.source = 'hn' and p.published_at > p_now - interval '24 hours' and p.deleted_at_source is null
    and o.last < p_now - interval '50 minutes'
    and exists (select 1 from public.topic_posts tp join public.topics t on t.id = tp.topic_id
                where tp.post_id = p.id and t.deleted_at is null)
  order by o.last, p.id
  limit p_limit
$$;

-- Puts scored topic posts of these posts back in the score queue, while under 24 hours old.
create function public.queue_rescores(p_posts uuid[], p_now timestamptz default now()) returns int
language sql set search_path = '' as $$
  with queued as (
    update public.topic_posts set stage = 'matched', status = 'ready', next_attempt_at = p_now
    where post_id = any (p_posts) and stage = 'scored'
      and coalesce(published_at, matched_at) > p_now - interval '24 hours'
    returning 1
  )
  select count(*)::int from queued
$$;

-- As in *_scores.sql, but a score whose total equals the current one adds no row; the topic post
-- still leaves the queue.
create or replace function public.save_scores(p_scores jsonb) returns int
language sql set search_path = '' as $$
  with s as (
    select * from jsonb_to_recordset(p_scores) as x (topic_post_id uuid, scoring_version text, signals jsonb,
      inputs jsonb, inputs_hash text, total int, bucket text, rules_only boolean)
  ), changed as (
    select s.*, tp.workspace_id from s join public.topic_posts tp on tp.id = s.topic_post_id
    where tp.current_score_id is null or tp.score_total is distinct from s.total
  ), added as (
    insert into public.scores (workspace_id, topic_post_id, scoring_version, signals, inputs, inputs_hash, total, bucket, rules_only)
    select workspace_id, topic_post_id, scoring_version, signals, inputs, inputs_hash, total, bucket, rules_only from changed
    on conflict (topic_post_id, scoring_version, inputs_hash) do nothing
    returning id, topic_post_id, total, bucket
  ), cur as ( -- the row just added, or the same score stored before
    select id, topic_post_id, total, bucket from added
    union all
    select sc.id, sc.topic_post_id, sc.total, sc.bucket
    from public.scores sc join changed c using (topic_post_id, scoring_version, inputs_hash)
  ), done as ( -- one update per row: Postgres won't apply two to the same row in one statement
    update public.topic_posts tp set stage = 'scored', status = 'done',
      current_score_id = coalesce(c.id, tp.current_score_id), score_total = coalesce(c.total, tp.score_total),
      bucket = coalesce(c.bucket, tp.bucket),
      inbox_at = coalesce(tp.inbox_at, case when c.bucket in ('act_now', 'review') then now() end)
    from s left join cur c on c.topic_post_id = s.topic_post_id
    where tp.id = s.topic_post_id
    returning 1
  )
  select count(*)::int from done
$$;

revoke execute on function public.posts_to_refresh(int, timestamptz), public.queue_rescores(uuid[], timestamptz)
  from public, anon, authenticated;
grant execute on function public.posts_to_refresh(int, timestamptz), public.queue_rescores(uuid[], timestamptz)
  to service_role;

-- The watchdog's job list, now with `engagement` (hourly: silent after about three missed runs).
create or replace function public.silent_jobs(p_now timestamptz default now())
returns table (job text, last_ok timestamptz)
language sql stable set search_path = '' as $$
  with limits (job, max_gap) as (values
    ('collect', interval '45 minutes'),
    ('process', interval '15 minutes'),
    ('engagement', interval '3 hours 15 minutes'),
    ('retention', interval '26 hours')
  )
  select l.job, (select max(r.finished_at) from public.job_runs r where r.job = l.job and r.status = 'ok')
  from limits l
  where coalesce(
    (select max(r.finished_at) from public.job_runs r where r.job = l.job and r.status = 'ok'),
    (select min(r.started_at) from public.job_runs r)
  ) < p_now - l.max_gap
$$;

-- Hourly, at 20 past: after the :15 collect has stored fresh posts.
select cron.schedule('engagement', '20 * * * *', $$select public.invoke_job('engagement')$$);
