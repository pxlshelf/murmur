-- T-024: members may read each source's breaker through source_status(), never the errors or
-- budgets in source_state; anonymous callers get nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.source_state (source, breaker, opened_at, last_error)
values ('hn', 'open', '2026-12-20 10:00Z', 'hn: secret detail in an error')
on conflict (source) do update set breaker = 'open', opened_at = excluded.opened_at, last_error = excluded.last_error;

set local role authenticated;
select is((select breaker || ' ' || since::text || ' ' || rate_limited from public.source_status() where source = 'hn'),
  'open 2026-12-20 10:00:00+00 false', 'signed-in users see the breaker and since when');
select throws_like($$select last_error from public.source_state$$, '%permission denied%', 'but not source_state itself');
reset role;

set local role anon;
select throws_like($$select * from public.source_status()$$, '%permission denied%', 'anonymous callers see nothing');
reset role;

select has_column('public', 'topic_sources', 'last_success_at', 'each pair keeps its last good collection');

select * from finish();
rollback;
