-- T-042: retention sized for the 500 MB Free database (measured 2026-12-26: ~19 MB a day, full by
-- about 2027-01-20 at 30 days). OD-15 changed by the founder on 2026-12-27: raw payloads are kept
-- 7 days, so replay works only inside a week. Posts that never matched a Topic go after 7 days too:
-- the gate checks a post once, so nothing reads them again except the 7-day match preview (T-041).
-- A post is kept while any Topic has a live match for it, or any match of it has feedback.

create or replace function public.run_retention(p_now timestamptz default now()) returns int
language plpgsql set search_path = '' as $$
declare
  run uuid;
  payloads int := 0;
  posts int := 0;
begin
  insert into public.job_runs (job, correlation_id) values ('retention', gen_random_uuid()) returning id into run;
  begin
    -- shortcut: at most 20,000 of each a day; collect stores ~4,000 posts a day now. Loop in batches if that changes.
    with expired as (
      select id from public.raw_payloads where fetched_at < p_now - interval '7 days' order by fetched_at limit 20000
    ), gone as (
      delete from public.raw_payloads r using expired e where r.id = e.id returning 1
    )
    select count(*) into payloads from gone;

    with expired as (
      select p.id from public.posts p
      where p.created_at < p_now - interval '7 days' and p.stage = 'deduped' and p.status = 'done' -- gated, not dead
        and not exists (select 1 from public.topic_posts tp where tp.post_id = p.id
          and (tp.stage <> 'unmatched' or exists (select 1 from public.feedback f where f.topic_post_id = tp.id)))
      order by p.created_at limit 20000
    ), gone as (
      delete from public.posts p using expired e where p.id = e.id returning p.story_id
    ), stories as (
      -- A story left with no posts goes with its last one.
      delete from public.stories s where s.id in (select story_id from gone)
        and not exists (select 1 from public.posts p where p.story_id = s.id and p.id not in (select id from expired))
    )
    select count(*) into posts from gone;

    update public.job_runs set status = 'ok', finished_at = now(), items_in = payloads + posts, items_out = payloads + posts
    where id = run;
  exception when others then
    -- The block's deletes are rolled back; the run row stays, failed, with the reason (R3).
    update public.job_runs set status = 'failed', finished_at = now(), error = sqlerrm where id = run;
  end;
  return payloads + posts;
end
$$;
