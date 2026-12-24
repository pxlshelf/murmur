-- T-026: v_dead_letters lists what ran out of tries, for operators only; a replay takes the item
-- out of it and leaves an audit row.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

update public.topic_sources set status = 'dead', attempts = 6, last_error = 'hn: answered 500'
where id = (select ts.id from public.topic_sources ts join public.topics t on t.id = ts.topic_id where ts.source = 'hn' and t.name = 'Supabase');

select is((select stage || ' ' || topic || ' ' || source || ' ' || attempts || ' ' || last_error from public.v_dead_letters),
  'collect Supabase hn 6 hn: answered 500', 'a dead pair is listed with its reason');

set local role authenticated;
select throws_like($$select * from public.v_dead_letters$$, '%permission denied%', 'signed-in users cannot list dead letters');
reset role;
set local role anon;
select throws_like($$select * from public.v_dead_letters$$, '%permission denied%', 'nor can anonymous callers');
reset role;

select public.replay_topic_source((select id from public.v_dead_letters), '00000000-0000-0000-0000-00000000000a');
select is((select count(*) from public.v_dead_letters), 0::bigint, 'a replayed item leaves the list');
select is((select action || ' ' || actor_user_id from public.audit_log order by at desc limit 1),
  'collect.replayed 00000000-0000-0000-0000-00000000000a', 'and the replay is audited with the operator');

select * from finish();
rollback;
