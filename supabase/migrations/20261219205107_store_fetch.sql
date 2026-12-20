-- T-020: normalise inside collect (ADR-026). One call stores a fetched response and the posts the
-- adapter made from it, in one transaction: the raw payload once, each post upserted on
-- (source, external_id), and an engagement snapshot at the fetch time. Running it again with the
-- same input changes no row (REQ-026, TST-190).
create function public.store_fetch(p_run uuid, p_source text, p_request_key text, p_fetched_at timestamptz,
  p_payload jsonb, p_posts jsonb) returns int
language plpgsql set search_path = '' as $$
declare
  hash text := encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex');
  raw_id uuid;
  changed int;
begin
  insert into public.raw_payloads (source, request_key, content_hash, payload, fetched_at, job_run_id)
  values (p_source, p_request_key, hash, p_payload, p_fetched_at, p_run)
  on conflict (source, request_key, content_hash) do nothing;
  select id into raw_id from public.raw_payloads
  where source = p_source and request_key = p_request_key and content_hash = hash;

  -- published_at is kept from the first time a post is seen: some feeds give no date, and then
  -- each fetch would move it.
  with up as (
    insert into public.posts as p (source, external_id, canonical_url, url_hash, author_handle, title, body,
      published_at, language, raw_payload_id, stage)
    select p_source, i.external_id, i.canonical_url, md5(i.canonical_url), i.author_handle, i.title, i.body,
      i.published_at, i.language, raw_id, 'normalised'
    from (select distinct on (external_id) *
      from jsonb_to_recordset(p_posts) as r (external_id text, canonical_url text, author_handle text, title text,
        body text, published_at timestamptz, language text, likes bigint, comments bigint, shares bigint, views bigint)
      order by external_id) i
    on conflict (source, external_id) do update set
      canonical_url = excluded.canonical_url, url_hash = excluded.url_hash, author_handle = excluded.author_handle,
      title = excluded.title, body = excluded.body, language = excluded.language, raw_payload_id = excluded.raw_payload_id
    where (p.canonical_url, p.author_handle, p.title, p.body, p.language)
      is distinct from (excluded.canonical_url, excluded.author_handle, excluded.title, excluded.body, excluded.language)
    returning 1
  )
  select count(*) into changed from up;

  insert into public.post_engagement (post_id, observed_at, likes, comments, shares, views)
  select p.id, p_fetched_at, i.likes, i.comments, i.shares, i.views
  from (select distinct on (external_id) *
    from jsonb_to_recordset(p_posts) as r (external_id text, canonical_url text, author_handle text, title text,
      body text, published_at timestamptz, language text, likes bigint, comments bigint, shares bigint, views bigint)
    order by external_id) i
  join public.posts p on p.source = p_source and p.external_id = i.external_id
  where coalesce(i.likes, i.comments, i.shares, i.views) is not null
  on conflict (post_id, observed_at) do nothing;

  return changed;
end
$$;

revoke execute on function public.store_fetch(uuid, text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.store_fetch(uuid, text, text, timestamptz, jsonb, jsonb) to service_role;
