-- T-035: Useful / Not useful feedback (REQ-043, data-model.md "feedback"). One current vote per
-- member per topic post, tied to the score it judged; a new vote replaces the old one.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  topic_post_id uuid not null references public.topic_posts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  value text not null check (value in ('useful', 'not_useful')),
  score_id uuid references public.scores on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_post_id, user_id)
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant select, insert, update on public.feedback to authenticated;
grant select, insert, update, delete on public.feedback to service_role;

-- Members read their workspace's votes (two members may disagree: both count) and write only
-- their own, on a topic post of that workspace, with a score of that topic post.
create policy "members read feedback" on public.feedback for select to authenticated
  using (public.is_member(workspace_id));
create policy "members vote" on public.feedback for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_member(workspace_id)
    and exists (select 1 from public.topic_posts tp where tp.id = topic_post_id and tp.workspace_id = feedback.workspace_id)
    and (score_id is null or exists (select 1 from public.scores s where s.id = score_id and s.topic_post_id = feedback.topic_post_id))
  );
create policy "members change their vote" on public.feedback for update to authenticated
  using (user_id = auth.uid() and public.is_member(workspace_id))
  with check (
    user_id = auth.uid() and public.is_member(workspace_id)
    and exists (select 1 from public.topic_posts tp where tp.id = topic_post_id and tp.workspace_id = feedback.workspace_id)
    and (score_id is null or exists (select 1 from public.scores s where s.id = score_id and s.topic_post_id = feedback.topic_post_id))
  );

-- The one way the app votes: the workspace and the judged score come from the topic post itself.
-- Security invoker, so RLS on topic_posts limits it to the caller's workspaces (0 rows otherwise).
create function public.set_feedback(p_topic_post uuid, p_value text) returns int
language sql security invoker set search_path = '' as $$
  with saved as (
    insert into public.feedback (workspace_id, topic_post_id, user_id, value, score_id)
    select tp.workspace_id, tp.id, auth.uid(), p_value, tp.current_score_id
    from public.topic_posts tp where tp.id = p_topic_post
    on conflict (topic_post_id, user_id) do update
      set value = excluded.value, score_id = excluded.score_id, updated_at = now()
    returning 1
  )
  select count(*)::int from saved
$$;
revoke execute on function public.set_feedback(uuid, text) from public, anon;
grant execute on function public.set_feedback(uuid, text) to authenticated;
