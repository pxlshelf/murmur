-- OD-19 (founder, 2026-12-19): turn Google News RSS on while Murmur is in personal use.
-- Google News feeds allow only "a personal feed reader for personal, non-commercial use", so this
-- must be turned off or deleted before the first beta workspace (roadmap Phase 4 dependencies).
insert into public.feature_flags (key, enabled) values ('source.google_news_rss', true)
on conflict (key, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000')) do update set enabled = true, updated_at = now();
