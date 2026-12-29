# Product requirements (PRD)

Source of truth for requirements, priorities, the R1–R9 targets, **scoring weights** and
**bucket thresholds**. Product context: [product-brief.md](product-brief.md). Features that
group these requirements: [features.md](features.md). Phases: [roadmap.md](roadmap.md). Tests:
[testing.md](testing.md).

Priority: **P0** = must ship in its phase; **P1** = should; **P2** = later or conditional.
Requirements come from the pitch (PROPOSED) unless marked otherwise. Founder decisions D1–D6 are
CONFIRMED ([decisions/README.md](decisions/README.md)).

## Reliability promises (R1–R9)

These are Murmur's contract. Each is a non-functional requirement (NFR-001 to NFR-009). **Every
target is a PROPOSED hypothesis until real traffic measures it.** None is measured yet. The error
budget policy is in [operations.md](operations.md#slos-and-error-budget-policy).

| NFR | # | Promise | SLI (how it is measured) | PROPOSED target | Holds on the free stack? | Test |
|---|---|---|---|---|---|---|
| NFR-001 | R1 | **No cross-tenant access.** A user never sees or changes another workspace's data. | RLS suite result; leaks found in review or report | 0, ever. A red suite blocks release. | **Yes.** RLS is in Postgres on every plan. | TST-010 |
| NFR-002 | R2 | **No lost user data.** Topics, feedback and settings survive any failure. | Restore drill outcome; measured RPO and RTO | RPO ≤ 24 h, RTO ≤ 4 h | **No.** Supabase Free has no automatic backups. Holds from Phase 4, when Supabase Pro's daily backups (kept 7 days) start ([ADR-016](decisions/ADR-016-backups-on-free-tier.md)). `[OPEN] OD-11` | TST-020 |
| NFR-003 | R3 | **No silent failure.** A failed source, job, AI call or delivery is visible to operators and, where it affects them, to users. | Failed runs and items that produced an operator alert or a visible status ÷ all failed runs and items | 100% | **Yes.** Run records live in Postgres; operator alerts go to a Slack webhook. | TST-030 |
| NFR-004 | R4 | **Fresh inbox.** | p95 of (`inbox_at` − `published_at`) per source, over 7 days, for posts that reach the inbox | < 3 h for HN and RSS. YouTube: < 12 h while on the default quota (estimated limit, [integrations.md](integrations.md#youtube-data-api-v3-phase-4)). | **Partly.** The design meets it, but Supabase Free pauses after a week of inactivity and whether pg_cron counts as activity is UNVERIFIED. Promised to users only from Phase 4 on Supabase Pro. | TST-040 |
| NFR-005 | R5 | **Correct, single alerts.** Act now alerts are never duplicated, never sent for the wrong Topic, never lost. | Duplicate sends; alerts owed but not sent after 1 h; p95 of (`sent_at` − `scored_at`) | 0 duplicates; 0 missed; p95 < 15 min after scoring | **Yes, up to Resend Free's 100 emails a day.** Above that, emails wait in the outbox (delayed, not lost). Upgrade trigger in [operations.md](operations.md#free-tier-cost-table). | TST-050 |
| NFR-006 | R6 | **Degrade, don't break.** If one source or the AI fails, the rest keeps working and the inbox says what is missing. | Inbox requests that succeed while a source or the AI is marked down | Inbox up whenever the database is up | **Yes.** | TST-060 |
| NFR-007 | R7 | **Available inbox.** | Successful health probes ÷ all probes per month (5-minute probe, [operations.md](operations.md#monitoring-and-alerts)) | 99.5%, single region (about 3.6 h a month of budget). A higher target would need multi-region, which is `[LATER]`. | **No.** Hobby and Free plans have no availability commitment and can pause on limits ([integrations.md](integrations.md#vercel-d1)). Measured from Phase 4; promised from Phase 5. | TST-070, TST-071 |
| NFR-008 | R8 | **Bounded cost.** A Topic, a tenant or a bug can't run up an unbounded AI or API bill. | Estimated AI spend per Topic and per workspace per day vs its cap; org spend vs Console limit | Hard caps (below); alert at 80% | **Yes.** App caps plus the Console spend limit. | TST-080 |
| NFR-009 | R9 | **Reproducible scores.** Any score can be explained and recomputed. | Re-scoring from stored inputs gives the same total and bucket | 100% for rules; AI results pinned by their stored output | **Yes.** | TST-090 |

**Spend caps (PROPOSED, estimated values):** $0.10 per Topic per day; $1.00 per workspace per
day; a Console organisation spend limit of $50 a month during the beta. Caps live in config, are
checked before every AI call, and reaching one moves posts to `rules_only` (never a silent stop).
See [operations.md](operations.md#cost-caps).

### Other NFRs

| ID | Requirement | Priority | Phase | Acceptance criteria | Test |
|---|---|---|---|---|---|
| NFR-010 | WCAG 2.2 AA, keyboard-operable, light and dark themes, 390 px and 1280 px widths | P0 | 1 | Automated accessibility check passes on every screen; manual keyboard pass per screen; both themes render with no raw values (Quartz lint) | TST-130, TST-140, TST-200 |
| NFR-011 | Security baseline: service-role key server-only, secrets never in the client bundle or the repo, OAuth tokens encrypted at rest, least-privilege keys, input validated at every trust boundary | P0 | 1 | CI secret scan clean; bundle check finds no server keys; [security.md](security.md) controls each have a test or a check | TST-150, TST-160 |
| NFR-012 | Privacy baseline: public posts only, no DMs or private profiles; only post text (and the Topic's words) goes to the AI; data never sold | P0 | 2 | Adapters fetch only public endpoints; the AI prompt builder accepts only the documented fields | TST-100, TST-160 |
| NFR-013 | Every network call has a timeout; no unbounded loop or fetch | P0 | 2 | Lint or contract test proves each adapter and client passes a timeout | TST-100 |
| NFR-014 | Inbox server response p95 < 1 s at the target load | P1 | 5 | Load test at target volume ([testing.md](testing.md#load-test)) | TST-071 |
| NFR-015 | Observability: structured logs with a correlation ID per run and per post; per-stage in, out, failed, latency and cost | P0 | 1 | Every job writes a `job_runs` row; logs carry `correlation_id` | TST-030 |
| NFR-016 | Running cost under $1 per user per month (gate hypothesis H-004) | P1 | 4 | Measured from `spend_daily` and invoices during the beta ([metrics.md](metrics.md)) | none (measured metric) |

## Functional requirements

### Accounts and workspaces (D2)

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-001 | Sign up and sign in with email. Methods: email link and Google ([ADR-024](decisions/ADR-024-sign-in-methods.md)). | P0 | 1 | A new user can sign up, sign in and sign out; sessions expire; auth errors show a cause. |
| REQ-002 | Signing up creates a workspace of one with the user as `owner`. Every tenant row belongs to a workspace. | P0 | 1 | After sign-up the user lands in their workspace; the database has one `workspaces` row and one `owner` membership. |
| REQ-003 | An owner invites members by email, removes members and changes roles (`owner`, `member`). A workspace always keeps at least one owner. | P0 | 1 | Invite → accept → member sees the workspace; a removed member loses access on the next request; removing the last owner is refused. |
| REQ-004 | A user in several workspaces can switch between them. | P1 | 1 | The switcher lists only the user's workspaces; the inbox shows only the selected workspace's Topics. |

### Topics

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-010 | Create, edit and delete a Topic: kind (Brand, Niche/Market, Client hunting), name, keywords, exclude words, competitors. | P0 | 3 | Validation: name 1–80 characters; 1–20 keywords; at most 50 excludes and 20 competitors; each term 1–100 characters. Delete asks for confirmation and removes the Topic's posts from the inbox. |
| REQ-011 | Alert settings per Topic: Act now alerts on or off per channel; Review digest on or off. | P0 | 4 | Settings save and take effect from the next scoring run. |
| REQ-012 | Guided Topic setup that a new user finishes in under 5 minutes (H-003). | P1 | 3 | Median measured setup time from `topic_setup_started` to `topic_created` in usability tests. |
| REQ-013 | Choose sources per Topic and add RSS feed URLs. | P1 | 3 | A feed URL is validated by fetching it once; invalid feeds show why. |

### Listening pipeline

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-020 | Collect Hacker News posts and comments matching each Topic. | P0 | 2 | Recorded-fixture contract tests pass; the canary Topic gets HN posts every cycle. |
| REQ-021 | Collect from RSS feeds (generic, and Google News RSS behind a flag) with conditional GET. | P0 | 2 | Contract tests pass; an unchanged feed returns 304 and creates no rows. |
| REQ-022 | Collect YouTube video comments and titles within quota. | P1 | 4 | Quota use stays under 80% of the daily allocation; quota errors open the breaker. |
| REQ-023 | Collect Bluesky posts. | P1 | 4 | As REQ-020, after re-verifying the API ([integrations.md](integrations.md#bluesky-at-protocol-phase-4)). |
| REQ-024 | Collect Reddit posts, only after written approval and agreed terms. | P2 | 4 | Built only if approval exists ([ADR-020](decisions/ADR-020-reddit-official-api-only.md)). |
| REQ-025 | Store every raw source payload; any stage can be replayed over a time range from stored payloads. | P0 | 2 | Replay of a time range reproduces the same normalised posts (idempotent). |
| REQ-026 | Normalise posts: canonical URL, plain text, author handle, published time, language, engagement. | P0 | 2 | Re-running normalise on the same payload changes nothing. |
| REQ-027 | Deduplicate by canonical URL and group near-duplicates into stories. | P0 | 2 | The same link from two sources is one post; near-duplicate titles within 48 h share a story. |
| REQ-028 | Relevance gate: a post enters a Topic only if it matches at least one keyword or competitor and no exclude word. | P0 | 2 | Gate unit tests cover phrase, case, word-boundary and exclude rules. |
| REQ-029 | Re-check engagement and re-score each post during its first 24 hours. | P0 | 3 | A post whose engagement rises crosses buckets; each re-score is a new stored score row. |

### Scoring and AI

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-030 | Score every gated post 0–100 from six signals with versioned weights, as specified [below](#scoring-specification). | P0 | 3 | Unit tests for each signal; totals match the worked examples in the spec. |
| REQ-031 | Bucket each scored post: Act now, Review, FYI ([thresholds](#buckets)). | P0 | 3 | Boundary tests at 49/50 and 74/75. |
| REQ-032 | Label intent and sentiment with the small model, in batches, only for gated posts. Outputs are schema-validated; every result stores model, prompt version, status and confidence. On timeout, malformed output, overload or spend cap: `rules_only`, marked in the UI. | P0 | 3 | Fault-injection tests for each failure give `rules_only` with a reason, never a silent default. |
| REQ-033 | Write a "why it matters" line and a next step with the larger model, for Act now posts only (D4). | P0 | 3 | Review and FYI posts never trigger an explanation call (asserted in tests). |
| REQ-034 | Client hunting: shifted weights; a drafted opening line for Act now leads; each community's self-promotion rules shown where known; Murmur never posts replies. | P1 | 3 | No code path posts to a third-party community (review check); the opening is copy-only. |
| REQ-035 | Every score is explainable (signal breakdown, inputs, weight version, scoring version) and recomputable. | P0 | 3 | TST-090. |

### Inbox

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-040 | Ranked inbox per Topic: Act now, then Review, each ordered by score then recency. FYI is out of the inbox but counted. | P0 | 3 | Ordering tests; FYI count visible. |
| REQ-041 | Search post text and filter by source, intent, bucket and date. | P1 | 3 | Filter counts match the rows shown (Quartz filter-bar rule). |
| REQ-042 | Post detail: text, source link, signal breakdown, intent label, why and next step (Act now), feedback buttons. | P0 | 3 | All states in [features.md](features.md#feat-009-inbox-and-post-detail). |
| REQ-043 | Useful / Not useful feedback on every post, stored with the score it judged. | P0 | 3 | One current vote per user per post; changing it updates the row and keeps history in `events`. |
| REQ-044 | The inbox says what is missing when a source or the AI is degraded. | P0 | 2 | One page-level warn alert names each degraded dependency and since when. |
| REQ-045 | Users see a sources status: each source's state and last successful collection. | P1 | 2 | Matches the operator source-health view for that workspace's sources. |

### Delivery and insights

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-050 | Instant email alert for each new Act now post. | P0 | 4 | TST-050; the alert links to the post detail in Murmur. |
| REQ-051 | Instant Slack alert for each new Act now post (incoming webhook). | P0 | 4 | As REQ-050. |
| REQ-052 | One daily digest of new Review posts per workspace member who opted in. | P1 | 4 | One digest per user per day (idempotency key per user per date). |
| REQ-053 | Delivery status stored; bounces and disconnected channels shown to the user. | P0 | 4 | A `no_service` Slack response flips the channel to Disconnected and shows an alert. |
| REQ-054 | Weekly insights: themes, blind spots, fix list, pivot signals. | P1 | 4 | Generated weekly per Topic; each item links to its posts. |
| REQ-055 | Niche trends: Rising (this week ≥ 1.5× the 4-week average and still climbing), Hot (most posts and replies now), Cooling (down ≥ 30% for two weeks running). | P1 | 4 | Rule tests on fixed series. Thresholds PROPOSED by the pitch. |

### Learning

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-060 | Feedback retunes weights per Topic: versioned, reversible, minimum sample before any move, capped step ([spec](#weight-learning)). | P1 | 4 | TST-180: bounds, minimum sample, revert. |

### Data rights and retention

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-070 | Export a workspace's data (Topics, feedback, settings, its scored posts) as JSON and CSV. | P0 | 4 | Export completes for the largest beta workspace; contents match the database. |
| REQ-071 | Delete a workspace or account. Runs as a verified job with an audit trail. | P0 | 4 | TST-170: no rows remain except the audit record. |
| REQ-072 | A deletion at the source propagates to Murmur. | P0 | 4 | A post seen deleted at the source is purged within 24 h of detection. |
| REQ-073 | Retention: posts 90 days (YouTube 30 days), aggregate totals 2 years, raw payloads 7 days (OD-15), posts no Topic matched 7 days. | P0 | 2 (raw payloads), 4 (all) | Retention job tests with fixed clocks. |
| REQ-074 | Theme follows the system setting before first paint, with a manual override (System, Light, Dark) in settings (D6). | P1 | 1 | No flash of the wrong theme; override persists across sessions. |

### Commercial readiness

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-080 | Billing. Provider and pricing: `[OPEN] OD-05`, `[OPEN] OD-06`. | P1 | 5 | Defined when the ODs close. |
| REQ-081 | Onboarding that gets a new workspace to its first useful post. | P1 | 5 | Time to first useful post is measured ([metrics.md](metrics.md)). |
| REQ-082 | A support channel. `[OPEN] OD-09`. | P1 | 5 | A user can reach support from the app. |

### Operator capabilities

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-110 | Operator source-health view: per source, state, last success, error rate, breaker state, rate budget. | P0 | 2 | Shows a forced failure within one cycle. |
| REQ-111 | A synthetic canary Topic runs end-to-end every cycle. | P0 | 2 | Canary freshness is a symptom alert. |
| REQ-112 | Dead-letter list with reason and a replay action for items and outbox rows. | P0 | 2 | Replay moves an item back to its stage with attempts reset; logged in `audit_log`. |
| REQ-113 | Spend caps per Topic and per workspace per day, checked before every AI call. | P0 | 3 | TST-080. |
| REQ-114 | Audit log for account, membership, Topic, export, deletion and operator actions. | P0 | 1 | Each listed action writes one row. |
| REQ-115 | Feature flags for new sources, scoring versions and prompts, changeable without a deploy. | P0 | 1 | Flipping a flag changes behaviour on the next job run. |

### Phase 6 (D5): paid add-ons and growth

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-090 | Paid add-on listening: X, Instagram, TikTok, LinkedIn. | P2 | 6 | Needs validation evidence and an ADR per source first. |
| REQ-091 | Benchmarks against similar brands (from totals of 10 or more teams, with opt-out: PROPOSED). | P2 | 6 | Needs consent design ([privacy.md](privacy.md)). |
| REQ-092 | Smart start: suggest keywords from similar Topics. | P2 | 6 | As REQ-091. |

### Phase 7: publishing

| ID | Requirement | Pri | Phase | Acceptance criteria |
|---|---|---|---|---|
| REQ-100 | Connect accounts with official OAuth; tokens encrypted; refresh safe under concurrency. | P2 | 7 | [integrations.md](integrations.md#publishing-phase-7-only) facts re-verified first. |
| REQ-101 | Draft a version per network; the user edits it. | P2 | 7 | |
| REQ-102 | Nothing publishes without the user's explicit approval of that exact post. | P2 | 7 | No code path publishes an unapproved draft. |
| REQ-103 | Idempotent publish queue with retries, then "reconnect" on auth failure. | P2 | 7 | Same outbox pattern as alerts. |
| REQ-104 | Results: likes and replies after 1 h, 1 day, 1 week. | P2 | 7 | |
| REQ-105 | Audience targeting where the network supports it. Never promise reach. | P2 | 7 | Copy review: no reach promises. |

## Scoring specification

Scoring version `v1`. This section is the source of truth for weights and thresholds. All values
are PROPOSED (from the pitch) or defined here, and are hypotheses to tune against the evaluation
set ([testing.md](testing.md#evaluation-set)). Changes ship as a new scoring version behind a
flag ([releases.md](releases.md#feature-flags)).

### Weights

| Signal | Brand | Niche/Market | Client hunting |
|---|---|---|---|
| Relevance | 25 | 25 | 25 |
| Reach | 20 | 20 | 5 |
| Speed | 20 | 20 | 25 (measured as freshness, below) |
| Intent | 20 | 20 | 35 |
| Sentiment | 10 | 10 | 5 |
| Source | 5 | 5 | 5 |
| **Total** | 100 | 100 | 100 |

Brand and Niche weights are PROPOSED by the pitch. The Client hunting column is defined here from
the pitch's rule "intent and freshness count more, reach counts less". Niche/Market starts equal
to Brand (ASSUMED).

### Signals

Each signal produces a value `s` from 0 to 1. Points = weight × s.

| Signal | Computation | Available when |
|---|---|---|
| Relevance | Rule value: 1.0 if a keyword phrase is in the title; 0.7 if only in the body; 0.6 if only a competitor matches. Multiply by 0.3 if the AI label says the post isn't about the Topic (`about_topic = false`). | Always (gate passed). |
| Reach | Engagement = the source's engagement sum (HN: points + comments; Bluesky: likes + reposts + replies; YouTube comment: likes + replies; Reddit: score + comments). `s` = percentile rank of the engagement among the same source's posts (same community, such as a subreddit, when it has at least 200 posts) over the trailing 14 days. | The source reports engagement and the baseline has at least 200 posts. Otherwise "not available". |
| Speed (Brand, Niche) | Velocity = engagement gained per hour since the previous observation (or since publication). `s` = percentile rank of velocity among the same source's posts of similar age (0–3 h, 3–12 h, 12–24 h) over 14 days. | As Reach. |
| Speed (Client hunting) | Freshness = max(0, 1 − age_hours ÷ 24) × reply factor, where reply factor = 1.0 for 0–2 replies, 0.7 for 3–10, 0.4 for more. | Always (age); reply factor 1.0 when replies are unknown. |
| Intent | Intent value by label and Topic kind (table below). Rules-only fallback: 0.5 if the text matches the kind's intent phrases (such as "looking for", "recommend", "hiring", "switching from"), else 0. | AI label, or the rules fallback. |
| Sentiment | `s` = absolute value of AI sentiment (−1 to 1): strength, not direction. | AI label only. Otherwise "not available". |
| Source | Per-source prior from config: news 1.0, HN 0.8, Reddit 0.8, YouTube 0.6, Bluesky 0.6, Threads 0.6 (PROPOSED, T-046), blog RSS 0.4. | Always. |

Intent values (PROPOSED by this doc, to be tuned):

| Label | Brand | Niche/Market | Client hunting |
|---|---|---|---|
| churn risk | 1.0 | 0.6 | 0.3 |
| complaint | 0.9 | 0.6 | 0.4 |
| buying | 0.7 | 0.7 | 1.0 |
| hiring | 0.2 | 0.5 | 1.0 |
| praise | 0.5 | 0.4 | 0.1 |
| none | 0 | 0 | 0 |

The five labels are fixed by D3. Whether "asking for help" becomes a sixth label without a kind
hue: `[OPEN] OD-13`. Until it is decided, asking-for-help posts are labelled `buying` (asking for
a product or service) or `none`.

### Missing signals

When a signal is "not available" (for example Reach and Speed for RSS), it is excluded and the
remaining weights are renormalised:

```text
total = round( 100 × Σ(weight_i × s_i) ÷ Σ(weight_i)  for available signals i )
```

The breakdown shows each excluded signal as "Not available", never as 0. Whether this lets news
items reach Act now too easily is a tuning question for the evaluation set ([RISK-05](risks.md)).

### Buckets

| Bucket | Score | Delivery |
|---|---|---|
| Act now | ≥ 75 | Top of the inbox; instant email or Slack alert; why line and next step (D4) |
| Review | 50–74 | In the inbox below Act now; daily digest; no ping |
| FYI | < 50 | Out of the inbox; counted in trends; promoted if a re-score moves it up |

Thresholds PROPOSED by the pitch; tuned against the evaluation set before the beta.

### Rules-only scores

When AI labels aren't available (timeout, malformed output, overload, spend cap, or the label
deadline of 60 minutes after batch submission passes), the post is scored `rules_only`: Intent
uses the rules fallback and Sentiment is "not available". The UI marks it "Not explained". When
labels arrive later, the 24-hour re-score picks them up. An Act now alert sent on a rules-only
score is never repeated by a later re-score (one alert per Topic and post, [ADR-013](decisions/ADR-013-alert-outbox.md)).

### Worked example (synthetic)

Brand Topic, an HN post: keyword in title (Relevance 1.0 → 25), Reach percentile 0.9 → 18,
Speed percentile 0.95 → 19, label `churn risk` (1.0 → 20), sentiment −0.6 → 6, Source HN 0.8 → 4.
Total 92 → Act now. The same post from RSS (Reach and Speed not available):
100 × (25 + 20 + 6 + 2) ÷ 60 = 88 → Act now. These numbers are synthetic test inputs, not
measurements.

### Weight learning

PROPOSED rules (REQ-060):
- Feedback since the last change must reach at least 20 votes, with at least 5 of each value,
  before weights move.
- Method: for each signal, compare mean `s` on Useful posts with mean `s` on Not useful posts.
  Move each weight by at most ±2 points toward the signals that separate them, then renormalise to
  100.
- Each weight stays within 0–40.
- Every change is a new row in `topic_weight_versions` with its reason; the previous version can
  be re-activated in one action.
- Runs at most once a day per Topic.
