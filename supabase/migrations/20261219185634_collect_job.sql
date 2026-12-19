-- T-019: the job runner for `collect` (architecture.md "One run at a time, leases and retries").
-- Jobs reach the database through the REST API, where a session advisory lock can't be held for a
-- whole run, so the job-level lock is a row with an expiry instead (ADR-025).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Each Topic × source pair is one work item for `collect`.
alter table public.topic_sources
  add column status text not null default 'ready' check (status in ('ready', 'dead')),
  add column attempts int not null default 0,
  add column last_error text,
  add column locked_until timestamptz,
  add column locked_by uuid;
drop index public.topic_sources_due;
create index topic_sources_due on public.topic_sources (next_collect_at) where enabled and status = 'ready';

-- One row per job while a run holds it. A crashed run's lock simply expires.
create table public.job_locks (
  job text primary key,
  holder uuid not null,
  locked_until timestamptz not null
);
alter table public.job_locks enable row level security;
revoke all on public.job_locks from anon, authenticated;

-- True when this run now holds the job's lock: it was free or its holder's time ran out.
create function public.try_job_lock(p_job text, p_holder uuid, p_ttl_s int) returns boolean
language sql set search_path = '' as $$
  with taken as (
    insert into public.job_locks as l (job, holder, locked_until)
    values (p_job, p_holder, now() + make_interval(secs => p_ttl_s))
    on conflict (job) do update set holder = excluded.holder, locked_until = excluded.locked_until
      where l.locked_until < now()
    returning 1
  )
  select exists (select from taken)
$$;

create function public.release_job_lock(p_job text, p_holder uuid) returns void
language sql set search_path = '' as $$
  delete from public.job_locks where job = p_job and holder = p_holder
$$;

-- Leases up to p_limit due pairs to this run. SKIP LOCKED: two runs never get the same row.
create function public.claim_topic_sources(p_run uuid, p_limit int, p_lease_s int)
returns table (id uuid, workspace_id uuid, source text, config jsonb, cursor jsonb, etag text,
  last_modified text, attempts int, terms text[])
language sql set search_path = '' as $$
  update public.topic_sources s
  set locked_until = now() + make_interval(secs => p_lease_s), locked_by = p_run
  from public.topics t
  where t.id = s.topic_id
    and s.id in (
      select q.id from public.topic_sources q
      where q.enabled and q.status = 'ready' and q.next_collect_at <= now()
        and (q.locked_until is null or q.locked_until < now())
        and exists (select from public.topics x where x.id = q.topic_id and x.deleted_at is null)
      order by q.next_collect_at
      limit p_limit
      for update skip locked)
  returning s.id, s.workspace_id, s.source, s.config, s.cursor, s.etag, s.last_modified, s.attempts,
    t.keywords || t.competitors
$$;

-- Operator replay of a dead pair (REQ-112): back to ready, and the audit log says who did it.
create function public.replay_topic_source(p_id uuid, p_actor uuid) returns void
language plpgsql set search_path = '' as $$
declare
  ws uuid;
begin
  update public.topic_sources
  set status = 'ready', attempts = 0, last_error = null, next_collect_at = now(), locked_until = null, locked_by = null
  where id = p_id and status = 'dead'
  returning workspace_id into ws;
  if ws is null then
    raise exception 'topic source % is not dead', p_id;
  end if;
  insert into public.audit_log (workspace_id, actor_user_id, action, target_type, target_id)
  values (ws, p_actor, 'collect.replayed', 'topic_source', p_id);
end
$$;

-- pg_cron → Edge Function. The URL and key come from Vault, never from this file
-- (development.md "Scheduled jobs"). A missing secret fails the cron run, where it shows.
create function public.invoke_job(p_job text) returns bigint
language plpgsql set search_path = '' as $$
declare
  url text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  key text := (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key');
begin
  if url is null or key is null then
    raise exception 'invoke_job: Vault needs project_url and secret_key';
  end if;
  return net.http_post(
    url := url || '/functions/v1/' || p_job,
    headers := jsonb_build_object('content-type', 'application/json', 'apikey', key),
    timeout_milliseconds := 150000 -- the Edge Function's own wall-clock limit
  );
end
$$;

revoke execute on function public.try_job_lock(text, uuid, int), public.release_job_lock(text, uuid),
  public.claim_topic_sources(uuid, int, int), public.replay_topic_source(uuid, uuid), public.invoke_job(text)
  from public, anon, authenticated;
grant execute on function public.try_job_lock(text, uuid, int), public.release_job_lock(text, uuid),
  public.claim_topic_sources(uuid, int, int) to service_role;

select cron.schedule('collect', '*/15 * * * *', $$select public.invoke_job('collect')$$);
