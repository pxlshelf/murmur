-- T-032: scores (REQ-030, REQ-031, R9). The rules are TypeScript, written once in
-- core/domain/score.ts; the process job reads each matched topic post's inputs here, scores it
-- and saves the score. Scores are append-only: a re-score with the same inputs adds nothing.

create table public.scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  workspace_id uuid not null,
  topic_post_id uuid not null references public.topic_posts on delete cascade,
  scoring_version text not null,
  signals jsonb not null, -- value, points and available, per signal
  inputs jsonb not null, -- what the score was computed from, without the post text
  inputs_hash text not null,
  total int not null check (total between 0 and 100),
  bucket text not null check (bucket in ('act_now', 'review', 'fyi')),
  rules_only boolean not null,
  unique (topic_post_id, scoring_version, inputs_hash)
);
create index scores_topic_post on public.scores (topic_post_id, created_at desc);
alter table public.scores enable row level security;
revoke all on public.scores from anon, authenticated;
grant select on public.scores to authenticated;
grant select, insert, update, delete on public.scores to service_role;
create policy "members read scores" on public.scores for select to authenticated
  using (public.is_member(workspace_id));

-- The current score, kept on the work item for the inbox order (data-model.md).
alter table public.topic_posts
  add column current_score_id uuid references public.scores on delete set null,
  add column score_total int,
  add column bucket text check (bucket in ('act_now', 'review', 'fyi')),
  add column inbox_at timestamptz;
create index topic_posts_inbox on public.topic_posts (workspace_id, bucket, score_total desc, published_at desc);

-- Matched topic posts not yet scored, oldest match first, with what scoring needs. Reach and Speed
-- are percentile ranks among the same source's posts published in the last 14 days, from each
-- post's latest engagement; they are null ("not available") under 200 such posts (prd.md).
-- Velocity: engagement gained per hour since the previous observation, or since publication.
create function public.score_inputs(p_limit int, p_now timestamptz default now())
returns table (id uuid, kind text, keywords text[], excludes text[], competitors text[], source text, news boolean,
  title text, body text, age_hours float8, replies bigint, reach float8, speed float8)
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
    case when k.n >= 200 and k.band is not null then k.speed end
  from public.topic_posts tp
  join public.topics t on t.id = tp.topic_id
  join public.posts p on p.id = tp.post_id
  left join public.raw_payloads r on r.id = p.raw_payload_id
  left join ranked k on k.id = p.id
  where tp.stage = 'matched' and tp.status = 'ready' and t.deleted_at is null
  order by tp.matched_at, tp.id
  limit p_limit
$$;

-- Saves each score once and makes it the topic post's current score. Act now and Review posts
-- enter the inbox (inbox_at, set once). Returns the topic posts scored.
-- shortcut: every score ends at stage 'scored', status 'done'; the explain stage and the 24-hour
-- re-score (REQ-029) pick up from here when they are built.
create function public.save_scores(p_scores jsonb) returns int
language sql set search_path = '' as $$
  with s as (
    select * from jsonb_to_recordset(p_scores) as x (topic_post_id uuid, scoring_version text, signals jsonb,
      inputs jsonb, inputs_hash text, total int, bucket text, rules_only boolean)
  ), added as (
    insert into public.scores (workspace_id, topic_post_id, scoring_version, signals, inputs, inputs_hash, total, bucket, rules_only)
    select tp.workspace_id, s.topic_post_id, s.scoring_version, s.signals, s.inputs, s.inputs_hash, s.total, s.bucket, s.rules_only
    from s join public.topic_posts tp on tp.id = s.topic_post_id
    on conflict (topic_post_id, scoring_version, inputs_hash) do nothing
    returning id, topic_post_id, total, bucket
  ), cur as ( -- the row just added, or the same score stored before
    select id, topic_post_id, total, bucket from added
    union all
    select sc.id, sc.topic_post_id, sc.total, sc.bucket
    from public.scores sc join s using (topic_post_id, scoring_version, inputs_hash)
  ), done as (
    update public.topic_posts tp set current_score_id = c.id, score_total = c.total, bucket = c.bucket,
      stage = 'scored', status = 'done',
      inbox_at = coalesce(tp.inbox_at, case when c.bucket in ('act_now', 'review') then now() end)
    from cur c where tp.id = c.topic_post_id
    returning 1
  )
  select count(*)::int from done
$$;

revoke execute on function public.score_inputs(int, timestamptz), public.save_scores(jsonb) from public, anon, authenticated;
grant execute on function public.score_inputs(int, timestamptz), public.save_scores(jsonb) to service_role;
