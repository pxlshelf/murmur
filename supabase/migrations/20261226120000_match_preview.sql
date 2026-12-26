-- T-041: match preview (REQ-012, first part). The Topic form tries typed terms on recent posts the
-- workspace may see: everything its own RSS feeds fetched (matched or not) and every post its
-- Topics matched. The app runs the gate on them, so the rule stays defined once (core/domain/gate.ts).
-- Hacker News is searched per keyword, so posts other workspaces' keywords fetched stay hidden.

create function public.preview_posts(ws uuid)
returns table (title text, body text, canonical_url text, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.title, p.body, p.canonical_url, p.published_at from public.posts p
  where public.is_member(ws) and p.created_at > now() - interval '7 days' and p.deleted_at_source is null
    and (
      exists (select 1 from public.raw_payloads r
        join public.topic_sources s on s.source = 'rss' and s.enabled and s.workspace_id = ws and r.request_key = s.config->>'url'
        join public.topics t on t.id = s.topic_id and t.deleted_at is null
        where r.id = p.raw_payload_id and r.source = 'rss')
      or exists (select 1 from public.topic_posts tp where tp.post_id = p.id and tp.workspace_id = ws)
    )
  order by p.published_at desc nulls last
  -- shortcut: the newest 1,000 only, so one preview stays small; page through them if workspaces outgrow it.
  limit 1000
$$;
revoke execute on function public.preview_posts(uuid) from public, anon;
grant execute on function public.preview_posts(uuid) to authenticated;
