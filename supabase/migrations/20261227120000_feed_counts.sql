-- T-043: what each of a workspace's own RSS feeds brought in over the last 7 days, so the founder
-- can drop a noisy feed. A post is counted for the feed whose fetch first stored it
-- (posts.raw_payload_id), so an item two feeds share counts once. Raw payloads expire after 7 days
-- (T-042), which is why the window is 7 days.

create function public.feed_counts(ws uuid)
returns table (topic_id uuid, url text, inbox bigint, review bigint)
language sql stable security definer set search_path = '' as $$
  select s.topic_id, s.config->>'url',
    count(tp.id) filter (where tp.bucket is not null),
    count(tp.id) filter (where tp.bucket in ('review', 'act_now'))
  from public.topic_sources s
  join public.topics t on t.id = s.topic_id and t.deleted_at is null
  left join public.raw_payloads r on r.source = 'rss' and r.request_key = s.config->>'url'
  left join public.posts p on p.raw_payload_id = r.id
  left join public.topic_posts tp on tp.post_id = p.id and tp.topic_id = s.topic_id and tp.matched_at > now() - interval '7 days'
  where public.is_member(ws) and s.workspace_id = ws and s.source = 'rss' and s.enabled and s.config ? 'url'
  group by s.topic_id, s.config->>'url'
$$;
revoke execute on function public.feed_counts(uuid) from public, anon;
grant execute on function public.feed_counts(uuid) to authenticated;
