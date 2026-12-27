-- T-045: AI labels (REQ-032, R8, R9). Every 10 minutes the `label` job sends scored topic posts to
-- the Claude Batch API, best rules score first and under the day's caps (core/ai/label.ts), and
-- stores the answers here. A good label puts its topic post back in the score queue, so `process`
-- re-scores it with the label. Posts stay scored by rules only until then, so the inbox never
-- waits for AI (architecture.md "AI stage").

create table public.ai_labels (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  workspace_id uuid not null,
  topic_post_id uuid not null references public.topic_posts on delete cascade,
  call text not null default 'label' check (call in ('label', 'explain')),
  model text not null,
  prompt_version text not null,
  status text not null check (status in ('submitted', 'succeeded', 'invalid', 'errored', 'expired', 'canceled')),
  confidence real,
  output jsonb, -- the checked label, or {"raw": ...} when it failed the check
  input_hash text not null,
  batch_id text not null,
  custom_id text not null,
  input_tokens int,
  output_tokens int,
  cost_usd numeric not null, -- the high estimate until the result arrives, then the real cost
  done_at timestamptz,
  unique (topic_post_id, call, prompt_version, input_hash)
);
create index ai_labels_open on public.ai_labels (batch_id) where status = 'submitted';
create index ai_labels_day on public.ai_labels (created_at);
alter table public.ai_labels enable row level security;
revoke all on public.ai_labels from anon, authenticated;
grant select on public.ai_labels to authenticated;
grant select, insert, update, delete on public.ai_labels to service_role;
create policy "members read ai labels" on public.ai_labels for select to authenticated
  using (public.is_member(workspace_id));

-- Scored topic posts from the last 24 hours with no label for this prompt version, best rules score
-- first, with today's (UTC) spend so far for their Topic and workspace.
create function public.label_inputs(p_limit int, p_prompt_version text, p_now timestamptz default now())
returns table (id uuid, workspace_id uuid, topic_id uuid, name text, kind text, keywords text[],
  title text, body text, topic_spent numeric, workspace_spent numeric)
language sql stable set search_path = '' as $$
  with spend as (
    select tp.topic_id, tp.workspace_id, a.cost_usd
    from public.ai_labels a join public.topic_posts tp on tp.id = a.topic_post_id
    where a.created_at >= date_trunc('day', p_now, 'UTC')
  )
  select tp.id, tp.workspace_id, tp.topic_id, t.name, t.kind, t.keywords, p.title, p.body,
    coalesce((select sum(s.cost_usd) from spend s where s.topic_id = tp.topic_id), 0),
    coalesce((select sum(s.cost_usd) from spend s where s.workspace_id = tp.workspace_id), 0)
  from public.topic_posts tp
  join public.topics t on t.id = tp.topic_id
  join public.posts p on p.id = tp.post_id
  where tp.stage = 'scored' and tp.status = 'done' and t.deleted_at is null and p.deleted_at_source is null
    and tp.matched_at > p_now - interval '24 hours'
    and not exists (select 1 from public.ai_labels a
                    where a.topic_post_id = tp.id and a.call = 'label' and a.prompt_version = p_prompt_version)
  order by tp.score_total desc nulls last, tp.id
  limit p_limit
$$;

-- One row per request of a batch just created. Returns the rows stored.
create function public.save_label_requests(p_batch text, p_model text, p_prompt_version text, p_rows jsonb) returns int
language sql set search_path = '' as $$
  with ins as (
    insert into public.ai_labels (workspace_id, topic_post_id, model, prompt_version, status, input_hash, batch_id, custom_id, cost_usd)
    select tp.workspace_id, tp.id, p_model, p_prompt_version, 'submitted', r.input_hash, p_batch, tp.id::text, r.cost_usd
    from jsonb_to_recordset(p_rows) as r (topic_post_id uuid, input_hash text, cost_usd numeric)
    join public.topic_posts tp on tp.id = r.topic_post_id
    on conflict (topic_post_id, call, prompt_version, input_hash) do nothing
    returning 1
  )
  select count(*)::int from ins
$$;

create function public.open_label_batches() returns setof text
language sql stable set search_path = '' as $$
  select distinct batch_id from public.ai_labels where status = 'submitted'
$$;

-- An ended batch's results. A request missing from them is marked errored, so the batch closes.
-- Good labels put their topic post back in the score queue. Returns the results stored.
create function public.save_label_results(p_batch text, p_rows jsonb) returns int
language sql set search_path = '' as $$
  with r as (
    select * from jsonb_to_recordset(p_rows) as x (custom_id text, status text, output jsonb, confidence real,
      input_tokens int, output_tokens int, cost_usd numeric)
  ), upd as (
    update public.ai_labels a set status = r.status, output = r.output, confidence = r.confidence,
      input_tokens = r.input_tokens, output_tokens = r.output_tokens, cost_usd = r.cost_usd, done_at = now()
    from r where a.batch_id = p_batch and a.custom_id = r.custom_id and a.status = 'submitted'
    returning a.topic_post_id, a.status
  ), missing as (
    update public.ai_labels a set status = 'errored', cost_usd = 0, done_at = now()
    where a.batch_id = p_batch and a.status = 'submitted' and a.custom_id not in (select custom_id from r)
    returning 1
  ), queued as (
    update public.topic_posts tp set stage = 'matched', status = 'ready', next_attempt_at = now()
    from upd where tp.id = upd.topic_post_id and upd.status = 'succeeded' and tp.stage = 'scored'
    returning 1
  )
  select count(*)::int from upd
$$;

revoke execute on function public.label_inputs(int, text, timestamptz), public.save_label_requests(text, text, text, jsonb),
  public.open_label_batches(), public.save_label_results(text, jsonb) from public, anon, authenticated;
grant execute on function public.label_inputs(int, text, timestamptz), public.save_label_requests(text, text, text, jsonb),
  public.open_label_batches(), public.save_label_results(text, jsonb) to service_role;

-- As in *_scores.sql, plus the topic post's latest good label (null: rules only).
drop function public.score_inputs(int, timestamptz);
create function public.score_inputs(p_limit int, p_now timestamptz default now())
returns table (id uuid, kind text, keywords text[], excludes text[], competitors text[], source text, news boolean,
  title text, body text, age_hours float8, replies bigint, reach float8, speed float8, label jsonb)
language sql stable set search_path = '' as $$
  with obs as (
    select p.id, p.source, l.comments, l.total,
      (l.total - coalesce(prev.total, 0))
        / greatest(extract(epoch from l.observed_at - coalesce(prev.observed_at, p.published_at)) / 3600, 0.1) as velocity,
      extract(epoch from l.observed_at - p.published_at) / 3600 as age_h
    from public.posts p
    cross join lateral (
      select e.observed_at, e.comments, (coalesce(e.likes, 0) + coalesce(e.comments, 0) + coalesce(e.shares, 0))::float8 as total
      from public.post_engagement e where e.post_id = p.id order by e.observed_at desc limit 1
    ) l
    left join lateral (
      select e.observed_at, (coalesce(e.likes, 0) + coalesce(e.comments, 0) + coalesce(e.shares, 0))::float8 as total
      from public.post_engagement e where e.post_id = p.id and e.observed_at < l.observed_at
      order by e.observed_at desc limit 1
    ) prev on true
    where p.published_at > p_now - interval '14 days'
  ), banded as (
    select o.*, count(*) over (partition by o.source) as n,
      percent_rank() over (partition by o.source order by o.total) as reach,
      case when o.age_h < 3 then 0 when o.age_h < 12 then 1 when o.age_h < 24 then 2 end as band
    from obs o
  ), ranked as (
    select b.*, percent_rank() over (partition by b.source, b.band order by b.velocity) as speed from banded b
  )
  select tp.id, t.kind, t.keywords, t.excludes, t.competitors, p.source,
    coalesce(r.request_key like 'https://news.google.com/%', false),
    p.title, p.body,
    greatest(extract(epoch from p_now - coalesce(p.published_at, tp.matched_at)) / 3600, 0),
    k.comments,
    case when k.n >= 200 then k.reach end,
    case when k.n >= 200 and k.band is not null then k.speed end,
    (select a.output from public.ai_labels a
     where a.topic_post_id = tp.id and a.call = 'label' and a.status = 'succeeded'
     order by a.done_at desc limit 1)
  from public.topic_posts tp
  join public.topics t on t.id = tp.topic_id
  join public.posts p on p.id = tp.post_id
  left join public.raw_payloads r on r.id = p.raw_payload_id
  left join ranked k on k.id = p.id
  where tp.stage = 'matched' and tp.status = 'ready' and t.deleted_at is null
  order by tp.matched_at, tp.id
  limit p_limit
$$;
revoke execute on function public.score_inputs(int, timestamptz) from public, anon, authenticated;
grant execute on function public.score_inputs(int, timestamptz) to service_role;

-- The watchdog's job list, now with `label` (every 10 minutes).
create or replace function public.silent_jobs(p_now timestamptz default now())
returns table (job text, last_ok timestamptz)
language sql stable set search_path = '' as $$
  with limits (job, max_gap) as (values
    ('collect', interval '45 minutes'),
    ('process', interval '15 minutes'),
    ('label', interval '45 minutes'),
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

select cron.schedule('label', '*/10 * * * *', $$select public.invoke_job('label')$$);
