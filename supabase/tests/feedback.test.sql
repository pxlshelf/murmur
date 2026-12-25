-- REQ-043: one current vote per member per topic post, tied to the score it judged; a member
-- can't vote in another workspace or point a vote at another workspace's post.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.topics (id, workspace_id, kind, name) values
  ('fb000000-0000-0000-0000-00000000000a', (select id from public.workspaces where name = 'Workspace A'), 'brand', 'Vote A'),
  ('fb000000-0000-0000-0000-00000000000b', (select id from public.workspaces where name = 'Workspace B'), 'brand', 'Vote B');
insert into public.posts (id, source, external_id) values ('fb000000-0000-0000-0000-000000000001', 'hn', 'fb-1');
insert into public.topic_posts (id, workspace_id, topic_id, post_id)
select ('fb000000-0000-0000-0000-0000000000' || right(t.name, 1) || '1')::uuid, t.workspace_id, t.id, 'fb000000-0000-0000-0000-000000000001'
from public.topics t where t.name in ('Vote A', 'Vote B');
insert into public.scores (id, workspace_id, topic_post_id, scoring_version, signals, inputs, inputs_hash, total, bucket, rules_only)
values ('fb000000-0000-0000-0000-0000000000c1', (select id from public.workspaces where name = 'Workspace A'),
  'fb000000-0000-0000-0000-0000000000a1', 'v1', '{}', '{}', 'fb', 60, 'review', true);
update public.topic_posts set current_score_id = 'fb000000-0000-0000-0000-0000000000c1' where id = 'fb000000-0000-0000-0000-0000000000a1';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);

select is(public.set_feedback('fb000000-0000-0000-0000-0000000000a1', 'useful'), 1, 'a member votes on a post of their workspace');
select is(public.set_feedback('fb000000-0000-0000-0000-0000000000a1', 'not_useful'), 1, 'and changes the vote');
select is((select value || '/' || score_id from public.feedback where topic_post_id = 'fb000000-0000-0000-0000-0000000000a1'),
  'not_useful/fb000000-0000-0000-0000-0000000000c1', 'one row: the latest vote, with the score it judged');
select is(public.set_feedback('fb000000-0000-0000-0000-0000000000b1', 'useful'), 0, 'a vote on another workspace''s post saves nothing');
select throws_ok($$insert into public.feedback (workspace_id, topic_post_id, value)
  values ((select id from public.workspaces where name = 'Workspace A'), 'fb000000-0000-0000-0000-0000000000b1', 'useful')$$,
  '42501', null, 'a vote in your workspace pointing at another workspace''s post is refused');
select throws_ok($$insert into public.feedback (workspace_id, topic_post_id, user_id, value)
  values ((select id from public.workspaces where name = 'Workspace A'), 'fb000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-00000000000b', 'useful')$$,
  '42501', null, 'nobody votes as someone else');
select throws_ok($$select public.set_feedback('fb000000-0000-0000-0000-0000000000a1', 'great')$$,
  '23514', null, 'only useful or not useful');

select * from finish();
rollback;
