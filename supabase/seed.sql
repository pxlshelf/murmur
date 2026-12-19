-- Local test data, loaded by `npx supabase db reset`. Fake people only; never real addresses.
-- a@test owns Workspace A, b@test owns Workspace B, c@test is a member of A.
-- Each user also gets their own "My workspace" from the sign-up trigger (REQ-002), as in real life.
-- No passwords: sign-in is by email link (OD-14), caught locally by Mailpit (port 54324).

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, encrypted_password,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', ''
from (values
  ('00000000-0000-0000-0000-00000000000a'::uuid, 'a@test'),
  ('00000000-0000-0000-0000-00000000000b'::uuid, 'b@test'),
  ('00000000-0000-0000-0000-00000000000c'::uuid, 'c@test')
) as u (id, email);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users where email in ('a@test', 'b@test', 'c@test');

update public.workspaces set name = 'Workspace A' where created_by = '00000000-0000-0000-0000-00000000000a';
update public.workspaces set name = 'Workspace B' where created_by = '00000000-0000-0000-0000-00000000000b';

insert into public.workspace_members (workspace_id, user_id, role)
select id, '00000000-0000-0000-0000-00000000000c', 'member' from public.workspaces where name = 'Workspace A';

-- One Topic in Workspace A with every source collect knows, so the local schedule has work
-- (T-019). Collecting calls the live HN API and feeds, and only once Vault has project_url and
-- secret_key (development.md "Scheduled jobs").
insert into public.topics (workspace_id, kind, name, keywords, competitors)
select id, 'brand', 'Supabase', '{supabase}', '{neon}' from public.workspaces where name = 'Workspace A';
insert into public.topic_sources (workspace_id, topic_id, source, config)
select t.workspace_id, t.id, s.source, s.config::jsonb
from public.topics t, (values ('hn', '{}'), ('rss', '{"url": "https://supabase.com/rss.xml"}'), ('rss', '{"google_news": true}')) as s (source, config)
where t.name = 'Supabase';
