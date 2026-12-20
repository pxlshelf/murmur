-- T-026: one place that says what a dead letter is (data-model.md "Dead letters"). Today only
-- collect pairs can die; posts, topic_posts and outbox rows join this view when their stages can.
-- Operators read it with the secret key; clients get nothing.
create view public.v_dead_letters with (security_invoker = true) as
  select 'collect'::text as stage, ts.id, ts.workspace_id, w.name as workspace, t.name as topic,
    ts.source, ts.config, ts.attempts, ts.last_error
  from public.topic_sources ts
  join public.topics t on t.id = ts.topic_id
  join public.workspaces w on w.id = ts.workspace_id
  where ts.status = 'dead';

revoke all on public.v_dead_letters from public, anon, authenticated;
grant select on public.v_dead_letters to service_role;
