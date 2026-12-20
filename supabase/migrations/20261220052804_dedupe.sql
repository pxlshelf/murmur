-- T-021: dedupe and stories (REQ-027), the first step of the `process` job. Pure database work, so
-- it is one function and one transaction; an advisory lock held for that transaction keeps two
-- runs from making two stories for the same thing (ADR-025 covers multi-call jobs).

create extension if not exists pg_trgm with schema extensions;
create index posts_title_trgm on public.posts using gin (title extensions.gin_trgm_ops);

-- PROPOSED values (roadmap T-021): how alike two titles must be, and how far apart in time.
-- Gives every normalised post a story, oldest first, and marks it deduped. Returns how many.
create function public.dedupe_posts(p_limit int) returns int
language plpgsql set search_path = '' as $$
declare
  r record;
  sid uuid;
  done int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('dedupe_posts')) then
    return 0; -- another run is deduping now
  end if;
  perform set_config('pg_trgm.similarity_threshold', '0.8', true);
  for r in
    select id, url_hash, title, published_at from public.posts
    where stage = 'normalised' and status = 'ready'
    order by published_at nulls last, id
    limit p_limit
    for update skip locked
  loop
    -- 1. The same link, from any source, is the same story.
    select story_id into sid from public.posts
    where url_hash = r.url_hash and story_id is not null and id <> r.id
    limit 1;
    -- 2. Otherwise a near-identical title within 48 hours.
    if sid is null and r.title is not null and r.published_at is not null then
      select story_id into sid from public.posts q
      where q.story_id is not null and q.id <> r.id
        and q.published_at between r.published_at - interval '48 hours' and r.published_at + interval '48 hours'
        and q.title operator(extensions.%) r.title
      order by extensions.similarity(q.title, r.title) desc, q.published_at
      limit 1;
    end if;
    -- 3. Otherwise it starts its own story.
    if sid is null then
      insert into public.stories (first_post_id, title) values (r.id, r.title) returning id into sid;
    else
      update public.stories set post_count = post_count + 1 where id = sid;
    end if;
    update public.posts set story_id = sid, stage = 'deduped' where id = r.id;
    done := done + 1;
  end loop;
  return done;
end
$$;

revoke execute on function public.dedupe_posts(int) from public, anon, authenticated;
grant execute on function public.dedupe_posts(int) to service_role;

select cron.schedule('process', '*/5 * * * *', $$select public.invoke_job('process')$$);
