-- T-046: Threads as a source (ADR-029). Only the source checks change; collection, gating and
-- scoring already work per source name.
alter table public.topic_sources drop constraint topic_sources_source_check,
  add constraint topic_sources_source_check check (source in ('hn', 'rss', 'youtube', 'bluesky', 'reddit', 'threads'));
alter table public.raw_payloads drop constraint raw_payloads_source_check,
  add constraint raw_payloads_source_check check (source in ('hn', 'rss', 'youtube', 'bluesky', 'reddit', 'threads'));
alter table public.posts drop constraint posts_source_check,
  add constraint posts_source_check check (source in ('hn', 'rss', 'youtube', 'bluesky', 'reddit', 'threads'));
alter table public.source_state drop constraint source_state_source_check,
  add constraint source_state_source_check check (source in ('hn', 'rss', 'youtube', 'bluesky', 'reddit', 'threads'));
