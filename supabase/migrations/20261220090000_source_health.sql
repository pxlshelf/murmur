-- T-024: source health. Each pair remembers its last good collection, and members may read the
-- breaker state of every source (no errors, no budgets: those are for operators only).

alter table public.topic_sources add column last_success_at timestamptz;

-- source_state has no client access; this is the part members may see.
create function public.source_status()
returns table (source text, breaker text, since timestamptz, rate_limited boolean)
language sql stable security definer set search_path = '' as $$
  select s.source, s.breaker, s.opened_at, coalesce(s.last_error = 'rate limited', false) from public.source_state s
$$;
revoke execute on function public.source_status() from public, anon;
grant execute on function public.source_status() to authenticated, service_role;
