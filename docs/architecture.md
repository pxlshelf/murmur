# Architecture

Status: **PROPOSED** target design. No code exists yet. The stack follows founder decision D1
and ADRs [008](decisions/ADR-008-supabase-platform.md) to [013](decisions/ADR-013-alert-outbox.md).
Tables are in [data-model.md](data-model.md); external facts in [integrations.md](integrations.md).

## Principles

- **Modular monolith** ([ADR-010](decisions/ADR-010-modular-monolith.md)): one repository, one
  Next.js app, one Supabase project per environment. Pure domain modules are shared by the app
  and the jobs.
- **Postgres is the backbone.** State, queues (as tables), leases, run records, the outbox and the
  spend ledger all live in Postgres. No separate queue product.
- **Scheduled work runs in Supabase, not Vercel** (Vercel Hobby cron runs at most once a day,
  [integrations.md](integrations.md#vercel-d1)). pg_cron triggers Edge Functions.
- **Every stage is idempotent, leased, bounded and recorded.** Nothing is fire-and-forget.
- **Degrade, don't break:** a failing source or AI call never blocks the others (R6).

## System context

```mermaid
flowchart LR
  user([Workspace member]) -->|browser| app[Murmur web app]
  operator([Operator: the founder]) -->|browser| app
  app --> db[(Supabase Postgres + Auth)]
  jobs[Murmur jobs: Edge Functions on pg_cron] --> db
  jobs -->|public search, RSS| sources[HN, RSS, YouTube, Bluesky, Reddit*]
  jobs -->|labels, explanations| claude[Claude API]
  jobs -->|alert emails| resend[Resend]
  jobs -->|alert messages| slack[Slack incoming webhooks]
  jobs -->|operator alerts| opsSlack[Operator Slack channel]
  resend -->|delivery webhooks| app
```

`*` Reddit only if approved (Phase 4). Phase 6 add-ons and Phase 7 publishing attach to the same
adapter and outbox patterns.

## Containers

```mermaid
flowchart TB
  subgraph Vercel["Vercel Hobby (D1)"]
    next["Next.js App Router<br/>screens, server actions, route handlers<br/>/api/health, /api/webhooks/resend"]
  end
  subgraph Supabase["Supabase project (per environment)"]
    auth[Auth]
    pg[(Postgres<br/>tables + RLS<br/>job state, outbox, spend ledger)]
    cron[pg_cron schedules]
    ef["Edge Functions (Deno)<br/>collect, process, label, score,<br/>explain, send, digest, insights,<br/>retention, deletion, watchdog"]
  end
  next -->|user JWT: RLS applies| pg
  next --> auth
  cron -->|HTTP trigger via pg_net, ASSUMED| ef
  ef -->|service role: server-only| pg
  ef --> ext[External APIs]
```

The service-role key exists only in Edge Function secrets and Vercel server-only environment
variables, never in the client bundle ([security.md](security.md#secrets)). Screens read data as
the signed-in user, so RLS applies to every user query.

Whether `pg_net` is available to make pg_cron call Edge Functions is UNVERIFIED (confirm in T-004).
Fallback: pg_cron runs SQL jobs directly, and an Edge Function is called from a Supabase
Cron HTTP job if Supabase Cron offers one.

## Modules

Target layout in [structure.md](structure.md). Dependencies point downward only.

| Module | Owns | May use |
|---|---|---|
| `app/` (routes, screens) | Layout and data loading only | `components/murmur`, Quartz, `lib/server` |
| `components/murmur/` | Product UI pieces and the meaning map (layer 3) | Quartz only |
| `lib/server/` | Server actions, auth helpers, Supabase clients | `core/` |
| `core/domain/` | Pure types and rules: Topic validation, gate, scoring, buckets, weight learning, trend rules | nothing (pure, no I/O) |
| `core/pipeline/` | Stage handlers, leases, retries, run records | `core/domain`, `core/adapters`, `core/ai`, `core/delivery` |
| `core/adapters/` | One module per source behind the adapter interface | `core/http` |
| `core/ai/` | Prompt templates (versioned), schema validation, batch client, spend checks | `core/http` |
| `core/delivery/` | Outbox writer, email and Slack senders | `core/http` |
| `core/http/` | The only network client: timeouts, retries with jitter, breaker hooks | nothing |
| `supabase/functions/` | Thin Edge Function entry points that call `core/pipeline` | `core/*` |

Business rules (weights, thresholds, gate rules) are defined once in `core/domain` and imported
by both the app and the jobs. Whether `core/` code runs unchanged in both Node (Vercel) and Deno
(Edge Functions) is ASSUMED: T-015 proves it, or picks a build step.

## Source adapters

Every source implements one interface ([ADR-011](decisions/ADR-011-source-adapter-interface.md)):

```ts
interface SourceAdapter {
  source: SourceId;                       // 'hn' | 'rss' | 'youtube' | 'bluesky' | 'reddit' | …
  search(q: TopicQuery, since: Date, budget: RateBudget, signal: AbortSignal): Promise<FetchResult>;
  refreshEngagement(ids: ExternalId[], signal: AbortSignal): Promise<FetchResult>;
  checkDeleted(ids: ExternalId[], signal: AbortSignal): Promise<DeletedResult>;
  normalise(raw: RawPayload): NormalisedPost[];   // pure
}
// FetchResult = { payloads: RawPayload[]; cursor?: string; rateLimit?: { retryAfterS?: number } }
// TopicQuery = { terms: string[]; feed?: { url; etag?; lastModified? } }   (feed: RSS only)
// RateBudget = { take(): boolean }    (asked before every request; false means stop)
```

The real types are in `core/adapters/types.ts` (built in T-017). An adapter returns a 429 as
`rateLimit` with what it already has, and throws on a 5xx, timeout, non-JSON body or changed
shape. `cursor` is left out when a run stopped early, so the next run starts from the same place.
RSS has no cursor: it sends the stored ETag and Last-Modified, a 304 gives no payloads, and
`FetchResult.validators` carries the new values to store on `topic_sources` (T-018). RSS and Atom
are read with a few regular expressions in `core/adapters/rss/adapter.ts`, not an XML library,
because `core/` takes web APIs only ([ADR-010](decisions/ADR-010-modular-monolith.md)). Shared
helpers (HTML to plain text, http(s)-only links, reading a 429) are in `core/adapters/shared.ts`.

Per adapter: its own timeout (default 15 s per request), rate budget (requests per window, from
[integrations.md](integrations.md)), and circuit breaker in `source_state`:

| Breaker state | Entered when | Behaviour |
|---|---|---|
| closed | Normal | Calls run |
| open | 5 consecutive failed calls, or any 429 or quota error | No calls until `next_probe_at` (backoff: 5, 15, 60 min, then hourly) |
| half_open | `next_probe_at` passes | One probe call; success → closed, failure → open |

A source in `open` shows as down in source health and in the degraded alert under the top bar of
every page (R6).

Built in T-024 (`core/pipeline/breaker.ts`):
- Only sources with one upstream have a breaker: HN, YouTube, Bluesky and Reddit. Each RSS feed is
  its own site, so a broken feed fails its own pair and never stops the others
  ([ADR-027](decisions/ADR-027-breaker-per-upstream.md)).
- A "call" is one pair's collection. While open, the source's pairs wait for `next_probe_at`
  without counting a failure. The wait between probes counts from when the breaker first opened:
  5 minutes, then 15, then 60, then hourly.
- Rate budget: each source has requests per hour (`HOURLY_BUDGET`, PROPOSED: 1,000 for HN and
  RSS), counted in `source_state.requests_in_window`. A run uses at most 100 per source, and
  never more than the hour has left.
- `collect` reads `source_state` at the start of a run and writes back the rows it changed at the
  end, under the job lock.
- What users see is `core/domain/source-health.ts`:
  - per pair: Collecting, Retrying, Rate limited, Down, Paused or Not started;
  - the alert names each source or feed in trouble. Down is fail; retrying and rate limited are
    warn.
  - So a source failing once shows as Retrying in the alert right away, and as Down after 5
    failures in a row (or one 429).

## Pipeline

```text
Collect → Normalise → Deduplicate → Group into stories → Relevance gate → Label (AI) → Score
        → Bucket → Explain (Act now only) → Deliver (outbox) ;  re-score during the first 24 h
```

Collect and normalise run together in `collect`: each response is stored and turned into posts in
one transaction (`store_fetch`, [ADR-026](decisions/ADR-026-normalise-in-collect.md)). `process`
starts at dedupe.

### Item states

Two state machines. Each row records `stage`, `status`, `attempts`, `last_error`,
`next_attempt_at`, `locked_until`, `locked_by` and timestamps ([data-model.md](data-model.md)).

**Post (global, one per source item):**

```mermaid
stateDiagram-v2
  [*] --> fetched: raw payload stored
  fetched --> normalised
  normalised --> deduped: story assigned
  deduped --> [*]
  fetched --> dead: attempts exhausted
  normalised --> dead
```

**Topic post (one per Topic × post, the tenant item):**

```mermaid
stateDiagram-v2
  [*] --> matched: gate passed
  [*] --> filtered: gate failed (not stored as topic post)
  matched --> scored: scored by rules at once (rules_only)
  scored --> matched: AI label arrives (re-score, ADR-028)
  scored --> explaining: bucket = Act now
  scored --> done: Review or FYI
  explaining --> done: why stored, or rules_only after retries
  done --> scored: re-score (first 24 h)
  explaining --> dead
```

`filtered` posts aren't stored per Topic (ASSUMED, to save space); the gate's counts are recorded
in `job_runs` so precision and recall can still be measured on the evaluation set.

### Jobs and schedules (PROPOSED)

All jobs are Edge Functions triggered by pg_cron, staggered so at most 8 run at once
([integrations.md](integrations.md#supabase)). Each invocation processes a bounded batch and
stops well before the 150 s Free wall-clock limit and 2 s CPU limit.

| Job | Schedule | Batch per run | Does |
|---|---|---|---|
| `collect` | every 15 min | Topic × source pairs that are due (interval per source: HN and RSS 60 min; YouTube 360 min; Bluesky 60 min) | Search, store raw payloads, normalise into posts, advance cursors |
| `process` | every 5 min | 500 posts | Dedupe, stories, gate → topic posts (normalise happens in `collect`, ADR-026). Dedupe built in T-021: one database call, `dedupe_posts`. Gate built in T-022: rules in `core/domain/gate.ts`; a post is checked only against Topics that collect from its source (for RSS, from the same feed); `items_in` = posts gated, `items_out` = topic posts made |
| `label` | every 10 min | Open batches, then up to 1,000 topic posts | **Built in T-045** ([ADR-028](decisions/ADR-028-label-after-rules-score.md)): store the results of ended batches (a good label puts its post back in the score queue), then send scored matches from the last 24 h, best rules score first, under the caps, as one Batch API request. One job instead of the planned `label-submit` and `label-collect`; no deadline. Without `ANTHROPIC_API_KEY` it labels nothing |
| `score` | every 5 min | 500 topic posts | Score, bucket; write outbox rows in the same transaction. **Built in T-032 as the last step of `process`, rules only** at first: `score_inputs` → `core/domain/score.ts` → `save_scores`. Since T-045 `score_inputs` also returns the post's latest good label, so a re-queued post is scored with it |
| `explain` | every 5 min | 20 Act now posts | Synchronous Sonnet call (D4) |
| `engagement` | hourly | Posts under 24 h old | Refresh engagement, queue re-scores. **Built in T-033** at 20 past the hour: HN posts that a live Topic matched and that have engagement (comments have none), 500 a run; waits while the HN breaker isn't closed; `queue_rescores` puts their topic posts back to `matched`, and `process` scores them again. A re-score with an unchanged total stores no row |
| `send` | every minute | 50 outbox rows | Deliver alerts |
| `digest` | hourly | Users whose local digest hour it is | Write digest outbox rows |
| `insights` | weekly (Monday 06:00 UTC) | Topics | Themes and trends (Batch API) |
| `retention` | daily 03:00 UTC | Expired rows | Delete per retention rules. Built in T-027 for raw payloads as SQL run by pg_cron (`run_retention()`), not an Edge Function |
| `deletion` | every 15 min | Open deletion requests | Delete and verify |
| `watchdog` | every 5 min | n/a | Symptom checks, health probe, operator alerts |

Intervals are hypotheses set to meet R4's 3-hour p95: worst case ≈ 60 min collection wait +
5 min process ≈ 1 h 5 min to a rules score (estimated); the AI label can move it later (ADR-028).

### One run at a time, leases and retries

- **Job level:** each job takes a lock row in `job_locks` at start (`try_job_lock`) and exits if
  it can't; the lock expires by itself if the run crashes. Not an advisory lock: jobs talk to the
  database through the REST API, which can't hold one for a whole run
  ([ADR-025](decisions/ADR-025-job-lock-and-cron-auth.md)). Overlapping cron runs never
  double-process.
- **Item level:** items are claimed with
  `UPDATE … SET locked_until = now() + interval '5 min', locked_by = $run
   WHERE id IN (SELECT id … WHERE status = 'ready' AND next_attempt_at <= now()
   ORDER BY … LIMIT $n FOR UPDATE SKIP LOCKED)`.
  A crashed run's lease simply expires.
- **Retries:** `next_attempt_at = now() + min(2^attempts × 30 s, 1 h) × random(0.5, 1.5)`.
  Max attempts: 6 for collection and processing, 3 for AI, 8 for delivery.
- **Built for `collect` in T-019:** the work item is a `topic_sources` row, leased by
  `claim_topic_sources`; the backoff rule is `core/pipeline/retry.ts`; pg_cron calls
  `invoke_job('collect')` every 15 minutes ([development.md](development.md#scheduled-jobs)).
- **Dead letters:** when attempts are exhausted, `status = 'dead'` with `last_error`. The operator
  view lists them; replay resets `attempts` and `status` and writes `audit_log` (REQ-112).
- **Idempotent writes:** posts upsert on `(source, external_id)`; raw payloads on
  `(source, request_key, content_hash)`; scores are append-only rows keyed by
  `(topic_post_id, scoring_version, inputs_hash)`; outbox rows insert with a unique
  `idempotency_key`. Re-running any stage changes nothing that's already correct.
- **Timeouts everywhere:** every outbound call goes through `http()` in `core/http/client.ts`.
  Its `timeoutMs` is required, and a lint rule (`eslint.config.mjs`) refuses a bare `fetch` in
  app, core, lib and Edge Function code. Retries are opt-in (`retries`), only after a network
  error, timeout, 429 or 5xx, with full-jitter backoff; `Retry-After` is honoured up to 30 s,
  longer and the response goes back to the caller. `onAttempt` reports every try, for the breaker
  (T-024). No exceptions.

### Backfill and replay

`replay --stage normalise|score|explain --from <ts> --to <ts> [--source] [--topic]` re-runs a
stage from stored raw payloads or stored labels. It writes new rows with the new version; it never
mutates history. It runs only against the local or dev sandbox unless the founder approves a
production replay ([operations.md](operations.md#runbooks)).

## AI stage

[ADR-009](decisions/ADR-009-claude-api.md). Model IDs and prices: [integrations.md](integrations.md#claude-api).

| Call | Model | Mode | Input | Output schema |
|---|---|---|---|---|
| Label | `claude-haiku-5-5` (pinned) | Message Batches API (default) | Topic name, kind, keywords; post title and text (truncated to 2,000 characters) | `{ about_topic: boolean, intent: 'complaint'\|'churn_risk'\|'buying'\|'hiring'\|'praise'\|'none', sentiment: number (−1..1), confidence: number (0..1) }` |
| Explain | `claude-sonnet-5-5` (pinned) | Synchronous; timeout 30 s; 2 attempts | Same, plus the signal breakdown | `{ why: string (≤ 200 chars), next_step: string (≤ 160 chars), opening_line?: string (Client hunting only, ≤ 280 chars) }` |
| Insights | `claude-sonnet-5-5` | Message Batches API | Post titles and short text for one Topic and week | Themes, blind spots, fix list, pivot signals (schema in T-task) |

Batch vs synchronous: Batch is the default; synchronous only for Act now explanations, because
those are latency-critical. `[OPEN] OD-10`.

Rules:
- **Validate every output** with structured outputs and a local schema check, and check
  `stop_reason`. Invalid → `rules_only` with the reason stored (no retry yet, ADR-028).
- **Store** model ID, prompt version, status (`succeeded`, `invalid`, `errored`, `expired`,
  `skipped_cap`), confidence, input hash, token counts and estimated cost for every call
  (`ai_labels`).
- **Pin** model IDs and prompt versions in config. A prompt change is a new version, tested
  against the evaluation set, and shipped behind a flag.
- **Untrusted text:** post text goes inside a delimited data block. The system prompt says it is
  data and must never be followed as instructions. Outputs are enums and bounded strings only;
  free text is rendered as plain text, never HTML or Markdown links ([security.md](security.md#prompt-injection)).
- **Spend check before every call** (R8). Cap reached → not sent → `rules_only`. Built in T-045 as a high estimate per request, summed with today's `ai_labels.cost_usd` (`core/ai/label.ts`); no `skipped_cap` rows are stored.

## Delivery and the outbox

[ADR-013](decisions/ADR-013-alert-outbox.md).

1. The `score` stage writes the score row, sets the bucket and, if the bucket is Act now and the
   Topic's alerts are on, inserts one `outbox` row per enabled channel **in the same
   transaction**. The key is `alert:{topic_id}:{post_id}:{channel_id}` (unique). A re-score never
   creates a second row.
2. `send` claims rows with `SKIP LOCKED`, marks `sending`, calls Resend (with the
   `Idempotency-Key` header) or the Slack webhook, then marks `sent` with the provider ID, or
   schedules a retry.
3. If the sender crashes after the provider accepted but before `sent` was recorded, the retry
   resends with the same idempotency key. Resend dedupes within 24 h
   ([integrations.md](integrations.md#resend)); Slack webhooks have no idempotency, so a crash in
   that window can duplicate a Slack message. This is the one known gap in R5 (estimated rare;
   counted by the duplicate SLI).
4. Permanent failures (Slack `no_service` and similar, email hard bounce) mark the **channel**
   disconnected, stop further sends to it and show an alert to the workspace (REQ-053).
5. **Alerts never wait for AI.** The alert carries the score, bucket, intent label (if any), the
   post's first line and a link to the post in Murmur; the why line lives in the app.
6. Digest rows use `digest:{user_id}:{local_date}`; weekly insights `insights:{topic_id}:{iso_week}`.

## Observability

- **Logs:** structured JSON, one line per event: `ts`, `level`, `job`, `correlation_id` (one per
  run), `item_id` (post or topic post), `stage`, `msg`, `duration_ms`, `error`. Never post text,
  emails or tokens in logs.
- **Run records:** every job run writes `job_runs` (in, out, failed, latency, estimated cost).
  This is the durable metric store; Supabase log retention is short and UNVERIFIED on Free.
- **Symptom alerts** ([operations.md](operations.md#monitoring-and-alerts)): freshness breached,
  source down, AI failure rate, outbox backlog, spend cap reached, canary stale, dead letters
  growing. Sent to the operator Slack channel by `watchdog`.
- **Canary:** a system workspace with a Topic on stable terms (such as "Hacker News") runs every
  cycle end-to-end; its posts never alert users. **Built (T-025):** see
  [operations.md](operations.md#monitoring-and-alerts).
- **Built so far (T-010):** `core/log.ts` (the logger: only the fields above can be logged, and
  emails and long tokens in `msg`/`error` are masked) and `core/pipeline/run.ts` (`runJob`: every
  job goes through it; it writes the `job_runs` row at start and finish, records a failure, then
  throws it on). Jobs pass it `restRunStore(url, serviceRoleKey)`.
- **Health:** `GET /api/health` returns 200 with DB reachability and the age of the last
  successful run per job; 503 if the DB is unreachable. Users see a "Sources" status
  (REQ-045); operators see the source-health view (REQ-110). **Built so far (T-005):** the
  project ref and whether Supabase's `/auth/v1/health` answers (`app/api/health/route.ts`; hosted
  `/rest/v1/` needs a secret key, so it can't be used). **Since T-013** the check is a database
  round trip instead: `watchdog_last_ok()`, open to the publishable key, says when the watchdog
  last finished ok. Older than 15 minutes (or never) → `degraded` (HTTP 200); no answer →
  `down` (HTTP 503). Job ages are not in the response; the watchdog alerts on silent jobs.

## Failure modes

| Stage | Failure | Detection | User impact | Automatic recovery | Manual runbook |
|---|---|---|---|---|---|
| Collect | Source timeout, 5xx, 429, quota exceeded, changed response shape | `job_runs` failure; breaker opens; contract parse error | That source's posts stop; inbox shows "YouTube isn't collecting since 10:40" | Retries with backoff; breaker probes; other sources continue | [RB-01](operations.md#rb-01-source-down) |
| Collect | Credentials or approval revoked (Reddit, Bluesky account) | 401 or 403 pattern | As above | Breaker stays open (no auto-retry on auth errors) | RB-01 |
| Normalise (in collect) | Payload doesn't match the parser | The raw payload is stored with no posts; the pair fails with the parse error, then goes `dead`; contract test fails on a new fixture | Missing posts from that source | Backoff, then none after max attempts | [RB-02](operations.md#rb-02-dead-letters-growing) (fix parser, replay) |
| Dedupe | False merge or missed duplicate | Evaluation set; user feedback | Duplicates in the inbox or a hidden post | None | RB-02 (fix rule, replay dedupe) |
| Gate | Keywords too broad or narrow | Precision and recall on the evaluation set; gate counts in `job_runs` | Noise or misses | None | Topic edit or rule fix |
| Score | Bug in a signal | TST-090 fails; score distribution shifts on the canary | Wrong ranking | None | [RB-05](operations.md#rb-05-bad-scoring-or-prompt-release) (flag back to the previous scoring version, replay) |
| AI | Timeout, 429, 529, 5xx, invalid JSON, batch expired | `ai_labels.status`; AI failure-rate alert | Posts show "Not explained" (`rules_only`) | Retries, then `rules_only`; the 24 h re-score picks up late labels | [RB-03](operations.md#rb-03-ai-failing) |
| AI | Spend cap reached | `spend_daily` ≥ cap; 80% alert | Posts "Not explained" until the cap resets | Resets at 00:00 UTC | [RB-04](operations.md#rb-04-spend-cap-reached) |
| AI | Prompt injection in post text | Output fails the enum or length schema; TST-160 | None (output rejected) | `rules_only` | [security.md](security.md#prompt-injection) |
| Deliver | Resend 429 or 5xx; Slack 429 | Outbox retries; backlog alert | Alert delayed | Backoff; `Retry-After` honoured | [RB-06](operations.md#rb-06-alerts-not-sending) |
| Deliver | Slack webhook revoked, email bounced | Permanent error code | "Slack disconnected" alert in the app; no further sends | Channel disabled | User reconnects; RB-06 |
| Deliver | Resend daily cap (100 on Free) | 429 or quota error; outbox backlog | Email alerts delayed until the next day | Retries next day | RB-06 and the upgrade trigger ([operations.md](operations.md#free-tier-cost-table)) |
| Auth | Supabase Auth down; email sign-in mail not delivered | Health probe; sign-in error rate | Can't sign in; signed-in sessions keep working until expiry | None | [RB-07](operations.md#rb-07-database-or-auth-down) |
| Database | Supabase down or **paused** (Free, after 1 week idle) | Health probe 503; watchdog silent | App down; jobs stop | None on Free | RB-07 (restore the project; move to Pro, [ADR-008](decisions/ADR-008-supabase-platform.md)) |
| Database | Size limit (500 MB on Free) approached | Daily size check in `watchdog` | Writes fail when full | Retention job | [RB-08](operations.md#rb-08-database-near-size-limit) |
| Database | Bad migration | Migration test in CI; error spike after deploy | Possible outage | None | [releases.md](releases.md#rollback) |

## Reliability engineering map

Where each reliability topic is specified and how it is tested.

| Topic | Specified in | Tested by |
|---|---|---|
| Idempotent writes | This doc ([leases and retries](#one-run-at-a-time-leases-and-retries)); [data-model.md](data-model.md) uniques | TST-190 (re-run each stage twice, assert no change) |
| One run at a time | This doc | TST-191 (two concurrent runs process disjoint items) |
| Per-stage status | [data-model.md](data-model.md) | TST-030 |
| Retries and dead letters | This doc; [operations.md](operations.md#runbooks) | TST-192 (fake clock, exhausted attempts → `dead`, replay works) |
| Source isolation | [Source adapters](#source-adapters) | TST-060, TST-100 |
| Backfill and replay | [Backfill and replay](#backfill-and-replay) | TST-193 |
| Timeouts | [Leases and retries](#one-run-at-a-time-leases-and-retries) | TST-100 (hung server fixture) |
| AI validation and fallback | [AI stage](#ai-stage) | TST-061, TST-160 |
| Version pinning | [AI stage](#ai-stage); [releases.md](releases.md#feature-flags) | TST-120 (evaluation set gate) |
| Spend caps | [AI stage](#ai-stage); [operations.md](operations.md#cost-caps) | TST-080 |
| Outbox and delivery tracking | [Delivery and the outbox](#delivery-and-the-outbox) | TST-050 |
| Migrations | [releases.md](releases.md#migrations-expand-migrate-contract) | TST-110 |
| RLS | [data-model.md](data-model.md#rls); [security.md](security.md) | TST-010 |
| Backups and restore | [operations.md](operations.md#backups-and-restore-drills) | TST-020 (drill) |
| Deletion | [data-model.md](data-model.md#deletion); [privacy.md](privacy.md) | TST-170 |
| Logs, metrics, symptom alerts, canary, health | [Observability](#observability); [operations.md](operations.md#monitoring-and-alerts) | TST-030, TST-040 |
| Feature flags, release gates | [releases.md](releases.md) | TST-194 (flag flip changes behaviour without deploy) |
| Security limits, audit, supply chain | [security.md](security.md) | TST-150, TST-160 |

## Trade-offs

| Choice | Gain | Cost | Revisit when |
|---|---|---|---|
| Postgres tables as queues (no pgmq or separate queue) | One system; transactional outbox; easy inspection | Polling load; manual leases | Polling queries exceed 10% of DB CPU (measured) |
| pg_cron + Edge Functions (not Vercel cron) | Free-tier schedules every minute | 150 s / 2 s CPU limits per run on Free; Deno runtime | A stage needs more CPU per item than a bounded batch allows |
| Batch API for labels | 50% cheaper | Up to 24 h latency; needs a deadline and `rules_only` | Labels routinely miss the 60 min deadline (measured) |
| Global posts with per-Topic links ([ADR-019](decisions/ADR-019-global-posts-tenant-links.md)) | One copy per public post; cheaper storage | RLS on posts needs a join | RLS query cost shows in p95 |
| Alerts don't include the AI why line | Alerts never wait on AI (R5, R6) | Alert text is shorter | Users ask for it in the beta |

## `[LATER]`: out of scope until traffic justifies it

| Item | Trigger to reconsider |
|---|---|
| Multi-region or read replicas | A paying customer requires > 99.5% (R7), or measured p95 latency from a key region > 1 s |
| Kubernetes, containers we run ourselves | A workload can't fit Edge Functions or Vercel functions (measured) |
| Microservices | More than one team works on the code |
| A separate queue product (pgmq, SQS and similar) | The polling trigger above |
| Chaos engineering beyond the fault-injection tests | After 3 months of SLOs met in production |
| 99.9%+ SLOs | Contractual demand and the budget for multi-region |
