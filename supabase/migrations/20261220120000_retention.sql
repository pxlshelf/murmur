-- T-027: the retention job for raw payloads (REQ-073). Pure database work, so pg_cron runs it as
-- SQL, with no Edge Function; it writes its own job_runs row like every job (NFR-015).
-- Posts keep their data: posts.raw_payload_id is set null when its payload goes (on delete set null).

-- [OPEN] OD-15: how long raw payloads are kept. 30 days is the recommendation, not yet decided.
-- Replay (npm run replay) works only inside this window.
create function public.run_retention(p_now timestamptz default now()) returns int
language plpgsql set search_path = '' as $$
declare
  run uuid;
  deleted int := 0;
begin
  insert into public.job_runs (job, correlation_id) values ('retention', gen_random_uuid()) returning id into run;
  begin
    -- shortcut: at most 20,000 a day; collect stores far fewer now. Loop in batches if that changes.
    with expired as (
      select id from public.raw_payloads where fetched_at < p_now - interval '30 days' order by fetched_at limit 20000
    ), gone as (
      delete from public.raw_payloads r using expired e where r.id = e.id returning 1
    )
    select count(*) into deleted from gone;
    update public.job_runs set status = 'ok', finished_at = now(), items_in = deleted, items_out = deleted where id = run;
  exception when others then
    -- The block's deletes are rolled back; the run row stays, failed, with the reason (R3).
    update public.job_runs set status = 'failed', finished_at = now(), error = sqlerrm where id = run;
  end;
  return deleted;
end
$$;

revoke execute on function public.run_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.run_retention(timestamptz) to service_role;

select cron.schedule('retention', '0 3 * * *', $$select public.run_retention()$$);
