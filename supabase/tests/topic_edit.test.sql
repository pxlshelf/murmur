-- REQ-010 editing: changing what the gate reads sends the Topic's matches back to the score step;
-- the score step can unmatch one; a rename alone changes nothing; members can't unmatch.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into public.topics (id, workspace_id, kind, name, keywords)
values ('ed000000-0000-0000-0000-000000000001', (select id from public.workspaces where name = 'Workspace A'), 'brand', 'Edit me', '{kestrel}');
insert into public.posts (id, source, external_id) values ('ed000000-0000-0000-0000-000000000002', 'hn', 'ed-1');
insert into public.topic_posts (id, workspace_id, topic_id, post_id, stage, status, bucket, score_total)
select 'ed000000-0000-0000-0000-000000000003', workspace_id, id, 'ed000000-0000-0000-0000-000000000002', 'scored', 'done', 'review', 60
from public.topics where id = 'ed000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
update public.topics set name = 'Edited' where id = 'ed000000-0000-0000-0000-000000000001';
reset role;
select is((select stage from public.topic_posts where id = 'ed000000-0000-0000-0000-000000000003'), 'scored', 'a rename alone leaves matches alone');

set local role authenticated;
update public.topics set keywords = '{osprey}' where id = 'ed000000-0000-0000-0000-000000000001';
reset role;
select is((select stage || '/' || status from public.topic_posts where id = 'ed000000-0000-0000-0000-000000000003'), 'matched/ready',
  'a member''s keyword edit sends the matches back to the score step');

select is(public.unmatch_topic_posts(array['ed000000-0000-0000-0000-000000000003']::uuid[]), 1, 'the score step unmatches one that no longer fits');
select ok((select stage = 'unmatched' and bucket is null and score_total is null
  from public.topic_posts where id = 'ed000000-0000-0000-0000-000000000003'), 'and it leaves the inbox');

update public.topics set keywords = '{kestrel}' where id = 'ed000000-0000-0000-0000-000000000001';
select is((select stage from public.topic_posts where id = 'ed000000-0000-0000-0000-000000000003'), 'matched', 'editing back re-checks it');

set local role authenticated;
select throws_ok($$select public.unmatch_topic_posts(array[]::uuid[])$$, '42501', null, 'members cannot unmatch posts');

select * from finish();
rollback;
