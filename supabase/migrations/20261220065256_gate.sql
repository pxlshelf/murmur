-- T-022: the relevance gate's database side. The rules themselves are TypeScript, written once in
-- core/domain/gate.ts; the process job reads deduped posts here, gates them against every live
-- Topic, and saves the matches. The process job lock (ADR-025) means one run at a time.

-- Deduped posts not yet gated, oldest first, with the feed or query that fetched them (the raw
-- payload's request_key), so a post enters only Topics that collect from that place.
create function public.posts_to_gate(p_limit int)
returns table (id uuid, source text, title text, body text, feed text)
language sql stable set search_path = '' as $$
  select p.id, p.source, p.title, p.body, r.request_key
  from public.posts p left join public.raw_payloads r on r.id = p.raw_payload_id
  where p.stage = 'deduped' and p.status = 'ready'
  order by p.published_at nulls last, p.id
  limit p_limit
$$;

-- Adds each match as a topic post (once) and marks the gated posts done. Returns the new topic posts.
create function public.save_gate(p_posts uuid[], p_matches jsonb) returns int
language sql set search_path = '' as $$
  with added as (
    insert into public.topic_posts (workspace_id, topic_id, post_id, published_at)
    select m.workspace_id, m.topic_id, m.post_id, p.published_at
    from jsonb_to_recordset(p_matches) as m (workspace_id uuid, topic_id uuid, post_id uuid)
    join public.posts p on p.id = m.post_id
    on conflict (topic_id, post_id) do nothing
    returning 1
  ), gated as (
    update public.posts set status = 'done'
    where id = any (p_posts) and stage = 'deduped' and status = 'ready'
    returning 1
  )
  select count(*)::int from added
$$;

revoke execute on function public.posts_to_gate(int), public.save_gate(uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.posts_to_gate(int), public.save_gate(uuid[], jsonb) to service_role;
