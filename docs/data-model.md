# Data model

Status: **partly built.** Tenancy, run records, audit and flags (Phase 1) and the content schema
(T-016) exist as migrations; the rest is still PROPOSED. This doc is the source of truth for tables, keys, RLS and retention. Pipeline
behaviour is in [architecture.md](architecture.md).

## Table count (resolves the pitch's 6, 7 or 10)

The pitch counted 6, 7 or 10 tables (`[OPEN] OD-03`). Derived from the requirements and the
reliability design, Murmur needs **26 tables for Phases 1–4** and **3 more for Phase 7
publishing (29)**. The extra tables over the pitch come from team workspaces (D2), raw payload
replay, the outbox, run records, spend caps, deletion and audit. Each has a reason below. Views
aren't counted.

## Conventions

- `id uuid primary key default gen_random_uuid()`; `created_at timestamptz not null default now()`.
- **Tenant tables** carry `workspace_id uuid not null references workspaces on delete cascade`,
  have RLS enabled, and are indexed on `workspace_id` first.
- **Global tables** hold public content or system state. They have RLS enabled with no client
  policies unless listed; jobs use the service role.
- Enum-like columns are `text` with a `check` constraint (simpler to migrate than Postgres enums).
- Money is estimated USD as `numeric(12,6)`.
- Work items share these columns: `status text` (`ready`, `leased`, `done`, `dead`, plus
  stage-specific values), `attempts int`, `last_error text`, `next_attempt_at timestamptz`,
  `locked_until timestamptz`, `locked_by uuid`.

## ER diagram

```mermaid
erDiagram
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ workspace_invites : has
  workspaces ||--o{ topics : owns
  topics ||--o{ topic_sources : uses
  topics ||--o{ topic_weight_versions : versions
  topics ||--o{ topic_posts : collects
  posts ||--o{ topic_posts : "appears in"
  posts }o--|| stories : "grouped in"
  posts ||--o{ post_engagement : observed
  raw_payloads ||--o{ posts : "parsed into"
  topic_posts ||--o{ ai_labels : labelled
  topic_posts ||--o{ scores : scored
  topic_posts ||--o{ feedback : judged
  workspaces ||--o{ alert_channels : configures
  alert_channels ||--o{ outbox : delivers
  topics ||--o{ themes : groups
  themes ||--o{ theme_weeks : counts
  topics ||--o{ insights_reports : reports
  workspaces ||--o{ spend_daily : spends
  workspaces ||--o{ events : records
  workspaces ||--o{ audit_log : audits
  workspaces ||--o{ deletion_requests : requests
```

Not drawn: `job_runs`, `source_state`, `feature_flags` (system tables).

## Tables

### Tenancy (Phase 1)

| Table | Why it exists | Key columns | Uniques and indexes (by query) |
|---|---|---|---|
| `workspaces` | The tenant (D2). A solo user is a workspace of one. | `name`, `created_by`, `is_system bool` (canary) | pk |
| `workspace_members` | Membership and role; the basis of every RLS check. | `workspace_id`, `user_id` (auth.users), `role check in ('owner','member')` | unique `(workspace_id, user_id)`; index `(user_id)` for "my workspaces" |
| `workspace_invites` | Pending invites by email. | `workspace_id`, `email`, `role`, `token_hash`, `expires_at`, `accepted_at` | unique `(workspace_id, lower(email))` where not accepted |

### Topics (Phase 2 minimal, Phase 3 full)

| Table | Why | Key columns | Uniques and indexes |
|---|---|---|---|
| `topics` | What to listen for. | `workspace_id`, `kind check in ('brand','niche','client_hunting')`, `name`, `keywords text[]`, `excludes text[]`, `competitors text[]`, `alerts_enabled bool`, `digest_enabled bool`, `deleted_at` | index `(workspace_id) where deleted_at is null` |
| `topic_sources` | Which sources a Topic uses, and per-source config (for RSS: `{"url": …}` or `{"google_news": true}`, see [integrations.md](integrations.md#google-news-rss-and-generic-rss-phase-2)). Also holds the collection cursor. | `workspace_id`, `topic_id`, `source`, `config jsonb`, `enabled`, `cursor jsonb`, `next_collect_at`, `etag`, `last_modified` | unique `(topic_id, source, config_hash)`; index `(next_collect_at) where enabled` for `collect` |
| `topic_weight_versions` | Versioned weights per Topic, reversible (REQ-060). | `workspace_id`, `topic_id`, `version int`, `weights jsonb`, `reason`, `active bool` | unique `(topic_id, version)`; unique `(topic_id) where active` |

### Content: global (Phase 2)

| Table | Why | Key columns | Uniques and indexes |
|---|---|---|---|
| `raw_payloads` | Exact source responses, for replay (REQ-025) and debugging. | `source`, `request_key` (query + cursor), `content_hash`, `fetched_at`, `payload jsonb`, `job_run_id` | unique `(source, request_key, content_hash)`; index `(fetched_at)` for retention and replay |
| `posts` | One row per public source item, shared across Topics ([ADR-019](decisions/ADR-019-global-posts-tenant-links.md)). | `source`, `external_id`, `canonical_url`, `url_hash`, `author_handle`, `title`, `body`, `published_at`, `language`, `story_id`, `raw_payload_id`, `deleted_at_source`, `stage`, work-item columns | unique `(source, external_id)`; index `(url_hash)` for dedupe; index `(published_at)`; trigram index on `title` for near-duplicates (`pg_trgm` ASSUMED) |
| `post_engagement` | Engagement over time for Reach, Speed and the 24 h re-score. | `post_id`, `observed_at`, `likes`, `comments`, `shares`, `views` | unique `(post_id, observed_at)`; index `(post_id, observed_at desc)` |
| `stories` | Groups of near-duplicates shown as one item. | `first_post_id`, `title`, `post_count` | pk |

### Pipeline per Topic: tenant (Phases 2–3)

| Table | Why | Key columns | Uniques and indexes |
|---|---|---|---|
| `topic_posts` | The tenant work item: a post matched to a Topic, its stage and its current score and bucket. | `workspace_id`, `topic_id`, `post_id`, `stage check in ('matched','labelling','scored','explaining','done','unmatched')`, work-item columns, `current_score_id`, `bucket check in ('act_now','review','fyi')`, `inbox_at`, `matched_at` | unique `(topic_id, post_id)`; index `(topic_id, bucket, score_total desc, published_at desc)` for the inbox; index `(status, next_attempt_at)` for claims |
| `ai_labels` | Every AI result with model, prompt version, status, confidence and cost (R9). Built in T-045; `cost_usd` is the estimate until the result arrives; status also `submitted` and `canceled`, no `skipped_cap`. | `workspace_id`, `topic_post_id`, `call check in ('label','explain')`, `model`, `prompt_version`, `status`, `confidence`, `output jsonb`, `input_hash`, `batch_id`, `custom_id`, `input_tokens`, `output_tokens`, `cost_usd` | unique `(topic_post_id, call, prompt_version, input_hash)`; index `(batch_id)` |
| `scores` | Append-only score history; recomputable (R9). Built in T-032 without `weight_version_id` (no `topic_weight_versions` yet); `inputs` never holds the post text. | `workspace_id`, `topic_post_id`, `scoring_version`, `weight_version_id`, `signals jsonb` (value, points, available per signal), `inputs jsonb` (engagement, baseline percentiles, label ID), `inputs_hash`, `total`, `bucket`, `rules_only bool` | unique `(topic_post_id, scoring_version, inputs_hash)`; index `(topic_post_id, created_at desc)` |
| `feedback` | Useful / Not useful (REQ-043), tied to the score it judged. **Built in T-035:** the app votes through `set_feedback(topic_post, value)`, which takes the workspace and the current score from the topic post; a new vote updates the row. Vote history in `events` waits for that table. | `workspace_id`, `topic_post_id`, `user_id`, `value check in ('useful','not_useful')`, `score_id`, `updated_at` | unique `(topic_post_id, user_id)` |

`topic_posts` denormalises `score_total` and `published_at` for the inbox index (kept in sync by
the `score` stage in the same transaction).

### Delivery and insights: tenant (Phase 4)

| Table | Why | Key columns | Uniques and indexes |
|---|---|---|---|
| `alert_channels` | Where alerts go and whether that works. | `workspace_id`, `kind check in ('email','slack')`, `target` (email address, or the Slack webhook URL encrypted), `status check in ('connected','disconnected')`, `last_error`, `created_by` | index `(workspace_id)` |
| `outbox` | Transactional outbox for every message (R5). | `workspace_id`, `idempotency_key`, `kind check in ('act_now','digest','insights')`, `channel_id`, `topic_post_id`, `payload jsonb`, work-item columns, `status` adds `sending`, `sent`, `failed`; `provider_message_id`, `sent_at`, `scored_at` | unique `(idempotency_key)`; index `(status, next_attempt_at)` |
| `themes` | Named themes per Topic. | `workspace_id`, `topic_id`, `name`, `first_seen_week` | unique `(topic_id, lower(name))` |
| `theme_weeks` | Weekly counts and the Rising / Hot / Cooling status (REQ-055). | `workspace_id`, `theme_id`, `iso_week`, `post_count`, `reply_count`, `status` | unique `(theme_id, iso_week)` |
| `insights_reports` | The weekly insights output (REQ-054). | `workspace_id`, `topic_id`, `iso_week`, `content jsonb`, `model`, `prompt_version`, `status` | unique `(topic_id, iso_week)` |

### Operations (Phases 1–3)

| Table | Why | Key columns | Uniques and indexes |
|---|---|---|---|
| `job_locks` | One row while a job run holds that job (ADR-025). | `job`, `holder`, `locked_until` | pk `job` |
| `job_runs` | Every job run: the durable metric store and run log (R3). | `job`, `correlation_id`, `source` (nullable), `topic_id` (nullable), `started_at`, `finished_at`, `status`, `items_in`, `items_out`, `items_failed`, `cost_usd`, `error` | index `(job, started_at desc)`; index `(source, started_at desc)` |
| `ops_alerts` | Operator alerts already sent, one row per open problem (T-013). The watchdog deletes the row once the problem is gone. | `key` (such as `job_silent:collect`), `sent_at` | pk `key`; service role only |
| `source_state` | Circuit breaker and rate budget per source (one row per source). | `source`, `breaker check in ('closed','open','half_open')`, `consecutive_failures`, `opened_at`, `next_probe_at`, `window_started_at`, `requests_in_window`, `last_success_at`, `last_error` | pk `source` |
| `spend_daily` | AI and API spend per Topic per day, checked before calls (R8). **Not built:** T-045 sums today's `ai_labels.cost_usd` instead (ADR-028); add it when a second paid call (explanations) needs the same check. | `workspace_id`, `topic_id`, `day`, `ai_usd_estimated`, `api_units`, `cap_usd` | unique `(topic_id, day)`; index `(workspace_id, day)` |
| `feature_flags` | Flags changeable without a deploy (REQ-115). | `key`, `enabled`, `workspace_id` (nullable: null = global), `value jsonb`, `updated_by` | unique `(key, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'))` |
| `audit_log` | Account, data and operator actions (REQ-114). Append-only. | `workspace_id` (nullable), `actor_user_id`, `action`, `target_type`, `target_id`, `details jsonb`, `at` | index `(workspace_id, at desc)` |
| `deletion_requests` | Deletion as a verified job (REQ-071). | `workspace_id`, `requested_by`, `scope check in ('workspace','account','topic')`, `status`, `requested_at`, `completed_at`, `verification jsonb` | index `(status)` |
| `events` | Product analytics events ([metrics.md](metrics.md#events)). | `workspace_id`, `user_id`, `name`, `properties jsonb`, `at` | index `(workspace_id, name, at)` |

### Phase 7: publishing (+3)

| Table | Why |
|---|---|
| `connected_accounts` | OAuth connections per network: encrypted access and refresh tokens, expiry, scopes, status. |
| `scheduled_posts` | Drafts, approvals, schedule; the publish queue (outbox pattern, idempotency key per post and network). |
| `post_results` | Network post ID and engagement at 1 h, 1 day, 1 week. |

Dead letters are not a separate table: they are rows with `status = 'dead'` in `posts`,
`topic_posts` and `outbox`, exposed through the operator view `v_dead_letters`.

Built in T-026: `v_dead_letters` (stage, id, workspace, topic, source, config, attempts,
last_error), service role only. Today it lists dead `topic_sources` pairs (stage `collect`), the
only items that can die so far. Add a `union all` arm when a later stage gets dead items.

## RLS

One `security definer` function, `is_member(ws uuid, min_role text default 'member') returns bool`,
checks `workspace_members` for `auth.uid()`. Policies:

| Table | select | insert / update / delete |
|---|---|---|
| `workspaces` | members | update: owners, the `name` column only. insert: only the sign-up trigger ([ADR-023](decisions/ADR-023-signup-trigger.md)). delete: via `deletion_requests` only. |
| `workspace_members` | members of that workspace | only through `remove_member` (an owner, or a member leaving) and `set_member_role` (owners); both refuse to leave a workspace without an owner |
| `workspace_invites` | owners | only through `invite_member` (owners; 20 a day per workspace) and `accept_invite` (the invited email only; single use; 7 days) |

**Built in T-007** (`supabase/migrations/*_tenancy.sql`). In plain words: people can read only
the workspaces they belong to. They never write these three tables directly; every change goes
through one of the functions named above, which check who is asking. Signed-out visitors get
nothing. The invite link carries a random token; the database keeps only its hash.
**Built in T-010** (`*_run_records_and_audit.sql`): `job_runs` (no client access; a run is
`running`, `ok` or `failed`, and a failed run must say why) and `audit_log` (owners read their
workspace's rows; nobody can change or delete a row, not even the service role). Triggers on the
three tenancy tables write the audit rows, so every path is covered: sign-up, invites, accepting,
role changes, removing and leaving. `audit_log.workspace_id` is not a foreign key, so the history
stays after a workspace is deleted.
**Built in T-009** (`*_member_list.sql`): `workspace_people(ws)` lists a workspace's members with
their emails (from `auth.users`), only for people in that workspace.
**Built in T-012** (`*_feature_flags.sql`): `feature_flags`, no client access; changes write
`audit_log`. How flags are used: [releases.md](releases.md#feature-flags).
**Built in T-016** (`*_content_schema.sql`), in plain words:
- Members add, change and delete their workspace's `topics` and `topic_sources`, but only the
  columns a person sets (name, keywords, config, on/off). Cursors, ETags and schedules belong to
  jobs. A source row can't point at another workspace's topic: the key is `(topic_id,
  workspace_id)`, and `topic_posts` uses the same key.
- `topic_posts` is read-only for members; jobs write it.
- A post, its engagement and its story are visible only to members of a workspace that has a
  topic post for that post. Nobody else sees them, signed in or not.
- `raw_payloads` and `source_state`: no client access.
- Left for later, on purpose: `topics.alerts_enabled` and `digest_enabled` (Phase 4),
  `topic_posts` score and bucket columns (Phase 3), and the trigram index on `posts.title`
  (T-021, with the duplicate threshold). `post_engagement` has no extra `desc` index: the unique
  `(post_id, observed_at)` serves newest-first reads too.
- Sources allowed: `hn`, `rss`, `youtube`, `bluesky`, `reddit` (Google News is `rss`). A new
  source needs a migration that widens the checks.

**Built in T-019** (`*_collect_job.sql`), in plain words:
- `topic_sources` is also `collect`'s work item. It gained `status` (`ready` or `dead`),
  `attempts`, `last_error`, `locked_until` and `locked_by`. Members can read these columns but not
  change them.
- `job_locks` (`job`, `holder`, `locked_until`): one row while a run holds a job. System only
  ([ADR-025](decisions/ADR-025-job-lock-and-cron-auth.md)).
- `cursor` holds an ISO time string: where the next search starts.

**Built in T-020** (`*_store_fetch.sql`, [ADR-026](decisions/ADR-026-normalise-in-collect.md)):
- `store_fetch(run, source, request_key, fetched_at, payload, posts)`, for jobs only: stores the
  raw payload once, upserts its posts (`stage = 'normalised'`, `url_hash = md5(canonical_url)`)
  and adds engagement snapshots at `fetched_at`. With the same input a second time, no row is
  written (TST-190).
- `published_at` is set when a post is first seen and never moved. `language` is what the source
  says (an RSS channel's `<language>`); null for HN. Detecting language from the text is not built
  (no need found yet).
- The canonical URL drops the fragment, tracking keys (`utm_*`, `fbclid`, `gclid` and similar),
  `www.` and a trailing slash, and sorts query keys (`core/pipeline/normalise.ts`).

**Built in T-021** (`*_dedupe.sql`): `dedupe_posts(limit)` gives each `normalised` post a story,
oldest first, then marks it `deduped`:
1. a post with the same `url_hash` (the same link, from any source) → that post's story;
2. else a post whose title is at least 0.8 alike (pg_trgm `similarity`, PROPOSED) and published
   within 48 hours either side (PROPOSED) → that story;
3. else a new story, with this post as `first_post_id`.
`stories.post_count` counts the posts. A GIN trigram index on `posts.title` serves step 2. The
whole run is one transaction under an advisory lock, so two runs never split one story. Running it
again changes nothing (TST-190).

**Built in T-022** (`*_gate.sql`): `posts_to_gate(limit)` lists `deduped` posts still `ready`,
with the feed or query that fetched them (`raw_payloads.request_key`). `save_gate(posts, matches)`
adds each match as a `topic_posts` row (`stage = matched`, `published_at` copied from the post),
once per Topic and post, and sets the gated posts to `status = done`, matched or not. A post is
gated once: a Topic made later sees earlier posts only after a gate replay (`npm run replay -- --stage gate`, RB-02).

**Built in T-024** (`*_source_health.sql`): `topic_sources.last_success_at` is set by collect after
a good collection (not after a rate limit). `source_status()` lets signed-in users read each
source's `breaker`, `since` (`opened_at`) and `rate_limited`, and nothing else from
`source_state`. Errors and budgets stay operator-only.
- Functions, for jobs and operators only: `try_job_lock`, `release_job_lock`,
  `claim_topic_sources`, `replay_topic_source`, `invoke_job`.
| `topics`, `topic_sources`, `alert_channels` | members | members (create, edit); delete: members (PROPOSED; `[OPEN] OD-17` whether only owners may delete) |
| `topic_weight_versions` | members | service role; re-activate via RPC (members) |
| `topic_posts`, `ai_labels`, `scores`, `themes`, `theme_weeks`, `insights_reports`, `spend_daily` | members | service role only |
| `feedback` | members | insert or update own row (`user_id = auth.uid()`) where member |
| `events` | none (operators via service role) | insert own events where member |
| `outbox` | members (status only, through view `v_delivery_status`) | service role only |
| `audit_log` | owners of that workspace | service role only (append-only: no update or delete grants) |
| `deletion_requests` | owners | insert: owners (workspace scope) or the user (account scope) |
| `posts`, `post_engagement`, `stories` | where `exists (topic_posts tp where tp.post_id = posts.id and is_member(tp.workspace_id))` | service role only |
| `raw_payloads`, `job_runs`, `source_state`, `feature_flags`, `job_locks` | none from clients | service role only |

User-facing source status (REQ-045) is a `security definer` function returning only state and
last-success time per source, no errors or payloads.

**R1 tests (TST-010)** create two workspaces with one user each and prove, for every table above,
that user A can't select, insert, update or delete user B's rows, including through joins to
global tables ([testing.md](testing.md#rls-tests)).

## Retention

PROPOSED (pitch), enforced by the `retention` job (REQ-073):

| Data | Kept | Then |
|---|---|---|
| `raw_payloads` | 7 days (OD-15, decided 2026-12-20 as 30 days, changed by the founder 2026-12-27 for the 500 MB Free database) | Deleted. Replay is possible only within this window. |
| `posts` no Topic matched (gated, no live match, no feedback) | 7 days from `created_at` (T-042) | Deleted with their unmatched topic posts and any story left empty. The gate checks a post once, so nothing reads them after the 7-day match preview. |
| `posts` and their `topic_posts`, `scores`, `ai_labels`, `post_engagement`, `feedback` | 90 days from `published_at`; **YouTube 30 days** ([integrations.md](integrations.md#youtube-data-api-v3-phase-4)) | Deleted. Feedback is first folded into weight versions (already done by the learning job). |
| Author handles | With the post (90 days) | Deleted with the post. Never copied into aggregates. `[OPEN] OD-08` |
| `theme_weeks`, `insights_reports`, `spend_daily` | 2 years | Deleted |
| `job_runs` | 90 days | Deleted (aggregated into monthly SLO reports first) |
| `events` | 2 years | Deleted |
| `outbox` | 90 days after `sent_at` or `dead` | Deleted |
| `audit_log` | 2 years (ASSUMED) | Deleted |

Built in T-027, changed in T-042: `run_retention()` runs daily at 03:00 UTC from pg_cron, as
SQL (no Edge Function, since it is pure database work). It deletes payloads fetched more than 7
days ago and never-matched posts made more than 7 days ago (at most 20,000 of each a run) and writes a `retention` row in `job_runs`; a failure deletes
nothing and records why. Posts made from a deleted payload stay, with `raw_payload_id` set to
null. The other rows in this table come with their tables (Phase 3 and 4).

**Size watch:** the database limit on Supabase Free is 500 MB ([integrations.md](integrations.md#supabase)).
`watchdog` checks `pg_database_size` daily and alerts at 70% ([RB-08](operations.md#rb-08-database-near-size-limit)).

## Deletion

1. A `deletion_requests` row is created (user, owner or source-deletion detection), and
   `audit_log` records it.
2. The `deletion` job deletes the scope in dependency order inside one transaction per batch.
3. It then **verifies**: counts rows still referencing the scope in every tenant table and stores
   the counts in `verification` (all must be 0). If any isn't 0 it retries; after 3 failures it is
   a dead letter and an operator alert (R3).
4. Source deletions: the `engagement` job calls `checkDeleted`; deleted posts get
   `deleted_at_source`, and their text, title and author are purged within 24 h (REQ-072).
5. Backups keep deleted data until they expire (7 days on Supabase Pro). The privacy notice must
   say so ([privacy.md](privacy.md#deletion-and-export)).
