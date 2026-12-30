# Integrations

Every external API, service and source Murmur uses or plans to use. **All facts were checked on
2026-12-14** against the URL next to them, unless marked UNVERIFIED. Terms and prices change, so
re-check each source's terms before its phase starts and before launch (T-task "re-verify" in
each phase gate, [roadmap.md](roadmap.md)).

How Murmur talks to sources is specified in [architecture.md](architecture.md#source-adapters)
and [ADR-011](decisions/ADR-011-source-adapter-interface.md).

## Listening sources: Phases 2–4

### Hacker News (Phase 2)

| Item | Fact | Status |
|---|---|---|
| API for keyword search | Algolia HN Search API, `https://hn.algolia.com/api/v1/`. `search_by_date?query=…&tags=(story,comment)&numericFilters=created_at_i>=<unix s>&hitsPerPage=100&page=N` gives newest first, with `nbPages` for paging. `search?filters=objectID:1 OR objectID:2` gets known items. Bad input answers 400. The server turns on `advancedSyntax` by itself (it shows in the response's `params`), so quoted phrases and `-word` work. | CONFIRMED by recorded responses (2026-12-19). The docs page still renders client-side only, so there is no written source. |
| Rate limit | The pitch says 10,000 requests an hour. | PROPOSED, UNVERIFIED |
| Official item API | `https://hacker-news.firebaseio.com/v0/`, with `/v0/item/<id>`, `/v0/updates`, `/v0/topstories` and others. The README says "There is currently no rate limit." Source: https://github.com/HackerNews/API | CONFIRMED |
| Auth | None needed for either API. | CONFIRMED: the Firebase README, and Algolia answered without a key (2026-12-19). |
| Approval or contract | None known. | ASSUMED |
| Engagement data | Algolia: `points` and `num_comments` on stories; both are `null` on comments. Firebase: `score` and `descendants`. A Firebase item that is gone returns `null`; a killed one has `"dead": true`; a deleted one has `"deleted": true` (README). | CONFIRMED by recorded responses (2026-12-19); `deleted` from the README only. |
| Outage or rate-limit response | Unknown. Responses carry no rate-limit headers. The adapter treats 429 as "slow down" (with `Retry-After` if sent) and any 5xx, timeout, non-JSON body or changed shape as a failure. | UNVERIFIED (never seen; the contract tests use made-up 429 and 5xx answers) |
| Mapping | `external_id` = HN item id. `canonical_url` = the story URL, or `https://news.ycombinator.com/item?id=<id>` for text posts and comments. Body = the HTML turned into plain text. `points` → likes, `num_comments` → comments. Dead and missing items count as deleted. | BUILT in T-017 (`core/adapters/hn/adapter.ts`) |

Use for client hunting: the monthly "Who is hiring" and "Freelancer? Seeking freelancer?" threads
(PROPOSED by the pitch).

### Google News RSS and generic RSS (Phase 2)

| Item | Fact | Status |
|---|---|---|
| Google News RSS documentation | None found. Google News Help has no RSS or API docs. Source: https://support.google.com/news/ | CONFIRMED (absence) |
| Google Terms of Service | Automated access must respect the machine-readable instructions on Google's pages, such as robots.txt. News articles shown in Google News may not be used without permission or as otherwise allowed by law. Source: https://policies.google.com/terms (effective 2026-07-30) | CONFIRMED (paraphrased) |
| Conditional GET | Send `If-None-Match` with the stored `ETag` and `If-Modified-Since` with the stored `Last-Modified`. A 304 means nothing changed. If both headers are sent, the server uses `If-None-Match`. Source: RFC 9110 §13.1.2, §13.1.3, §8.8.2, §8.8.3, https://www.rfc-editor.org/rfc/rfc9110#name-conditional-requests | CONFIRMED (§8.8 verbatim; §13 from a summary) |
| Polling etiquette | Poll a feed at most once per collection interval, always conditionally, with a descriptive User-Agent. Back off on 429 or 503, honouring `Retry-After`. | ASSUMED (common practice, no single official source) |
| Engagement data | None. Reach and Speed are "not available" for RSS (see [prd.md](prd.md#missing-signals)). | CONFIRMED (RSS has no engagement fields) |
| Storage | Store the headline, link, source name, published time and the feed's summary only. Never fetch or store full article text. | BUILT in T-018: the adapter reads `description` or `summary` only, never `content` or `content:encoded` |
| Google News feed copyright line | Every Google News feed says: "This XML feed is made available solely for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited." Source: the `<copyright>` element of the recorded feed, `tests/contract/rss/fixtures/google-news.xml` | CONFIRMED (verbatim, 2026-12-19) |
| Conditional GET in practice | `supabase.com/rss.xml` (ETag and Last-Modified) and GitHub's `releases.atom` (weak ETag) answered 304 to a repeat request. Google News sent neither header, so it always answers 200 with the full feed. | CONFIRMED by live requests (2026-12-19) |
| Feed config | A `topic_sources` row for `rss` has config `{"url": "https://…"}` or `{"google_news": true}`. `feedUrl()` checks it: http(s) only, no private or local addresses, and Google News only while the flag is on. Every fetch, redirects included (followed by hand, at most 3), first passes `publicOnly`: the host must not be, or resolve to, a private address (T-038; DNS rebinding between the check and the fetch is a known gap). Google News search URL: `https://news.google.com/rss/search?q=<terms joined with OR>&hl=en-US&gl=US&ceid=US:en`. | BUILT in T-018 (`core/adapters/rss/adapter.ts`) |

**Risk:** Google News RSS is an undocumented endpoint and could change or block automated use at
any time. It ships behind a feature flag (`source.google_news_rss`), and its loss must not affect
other sources ([RISK-03](risks.md)). Whether to use it at all is open: `[OPEN] OD-19`. The feed's
own copyright line (above) forbids any use other than a personal, non-commercial feed reader, and
Murmur is a business product. **Founder decision (OD-19, 2026-12-19):** use it while Murmur is in
personal use, and remove it later. Migration `20261219182042_google_news_flag.sql` turns the flag
on for everyone; it must go off before the first beta workspace (Phase 4 dependency).

### YouTube Data API v3 (Phase 4)

| Item | Fact | Status |
|---|---|---|
| Default quota | 10,000 units a day for most endpoints, plus separate allocations of 100 `search.list` calls a day and 100 `videos.insert` calls a day. Resets at midnight Pacific time. Sources: https://developers.google.com/youtube/v3/getting-started , https://developers.google.com/youtube/v3/determine_quota_cost | CONFIRMED |
| Costs | `search.list` 1 call of its 100 a day. `commentThreads.list` 1 unit. `videos.list` 1 unit. Every page of a paginated result costs again. | CONFIRMED (same pages) |
| More quota | Only after an audit for compliance with the YouTube API Services Terms. Form: https://support.google.com/youtube/contact/yt_api_form . No timeline is stated. Source: https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits | CONFIRMED |
| Storage rules | Non-authorised API data (such as search results) may be stored only as long as needed and **no longer than 30 calendar days**, then deleted or refreshed. Show the most up-to-date data available. Source: https://developers.google.com/youtube/terms/developer-policies (§III.E.4) | CONFIRMED (partly from a summary: re-read before Phase 4) |
| Deletion on user request | "as soon as possible and within 7 calendar days" (same page). | CONFIRMED (same caveat) |
| Quota-exceeded response | Expected to be HTTP 403 with reason `quotaExceeded`. | UNVERIFIED |
| Design impact | About 100 searches a day for the whole project. That allows about 4 Topics polled hourly, or 25 Topics every 6 hours. YouTube freshness therefore can't meet R4 at scale on the default quota. See [prd.md](prd.md#reliability-promises-r1r9). | Estimated |

YouTube's 30-day storage limit is shorter than Murmur's proposed 90-day post retention. YouTube
posts get a 30-day retention override ([data-model.md](data-model.md#retention)).

### Bluesky (AT Protocol, built in T-044)

Checked by calling the API on 2026-12-27; docs.bsky.app still redirects to empty pages.

| Item | Fact | Status |
|---|---|---|
| Search endpoint | `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts` with `q`, `sort=latest`, `limit` (100 works), `since`, `until` (ISO times, `until` inclusive). Phrases in double quotes. | CONFIRMED (live calls) |
| Auth | Search and `app.bsky.feed.getPosts` answer 200 with no account. Any search that sends `cursor` answers 403 without an account, so Murmur pages back in time with `until`. `public.api.bsky.app` answered 403 to every call. | CONFIRMED from a home connection; UNVERIFIED from Supabase's servers |
| Post fields | `uri` (at://did/app.bsky.feed.post/rkey), `author.did`, `author.handle`, `record.text` (plain text), `record.createdAt`, `record.langs`, `indexedAt`, `likeCount`, `replyCount`, `repostCount`, `quoteCount`. A page may hold slightly fewer posts than `limit` even when more exist. | CONFIRMED |
| Lookup | `getPosts` takes up to 25 `uris`; a deleted or unknown post is left out of the answer. | CONFIRMED for 2 URIs; the 25 limit is from the lexicon, UNVERIFIED |
| Rate limits, 429 shape | No rate-limit headers seen. Unknown. | UNVERIFIED: the budget is 300 requests an hour until real runs show more is safe |

If Bluesky starts refusing calls without an account, use a dedicated Murmur service account, never
a user's credentials.

### Threads (Meta, built in T-046)

Read from Meta's docs on 2026-12-28 (keyword search, retrieve posts, long-lived tokens, overview,
Platform Terms of 2026-02-03). No call has been made yet: Murmur has no token.

| Item | Fact | Status |
|---|---|---|
| Search endpoint | `GET https://graph.threads.com/v1.0/keyword_search` with `q` (required), `search_type` (`TOP` default or `RECENT`), `search_mode` (`KEYWORD` or `TAG`), `media_type`, `since` and `until` (Unix time), `limit` (default 25, max 100), `author_username`, `fields`. Keywords Threads deems sensitive return an empty array. | CONFIRMED (docs) |
| Fields | `id`, `text`, `media_type`, `permalink` (left out for copyrighted or flagged media), `shortcode`, `timestamp` (ISO 8601, `+0000`), `username`, `is_reply`, `is_quote_post`; `owner` is not returned. No engagement counts. | CONFIRMED (docs) |
| Paging | No cursor shown for search; Murmur pages back with `until`. | UNVERIFIED |
| Limits | 2,200 queries a rolling 24 hours per user, across apps; repeats count; queries with no results don't. The answer when over it is not documented (Murmur treats 429 as the limit). | CONFIRMED limit; UNVERIFIED error |
| Access | `threads_basic` and `threads_keyword_search`. "If your app has not been approved for the `threads_keyword_search` permission, the search is performed only on posts owned by the authenticated user." Business Verification is not mentioned on these pages. | CONFIRMED (docs) |
| Tokens | Short-lived 1 hour; exchanged server-side (`th_exchange_token`, needs the app secret) for a long-lived token valid 60 days, refreshable (`refresh_access_token?grant_type=th_refresh_token`) once at least 24 hours old and not expired. Murmur sends it as `Authorization: Bearer`. | CONFIRMED lifetime; UNVERIFIED Bearer header |
| Terms | Platform Terms 3.a forbid surveillance tools, selling Platform Data, and building user profiles without consent; 3.d requires updating or deleting Platform Data promptly on a user's or Meta's request, and when no longer needed. The privacy policy must say how users can ask for deletion. No caching or attribution rule found. | CONFIRMED (Platform Terms) |

### Reddit Data API (Phase 4, only if approved)

| Item | Fact | Status |
|---|---|---|
| Commercial use | The pitch says business use needs Reddit's written approval and a contract, and that approval reportedly takes 2–4 weeks. | PROPOSED, UNVERIFIED: the Reddit Help Center returned 403 and `redditinc.com` / `reddit.com/wiki/api` failed to fetch on 2026-12-14. |
| Price | The pitch reports $0.24 per 1,000 calls. | PROPOSED, UNVERIFIED |
| Free-tier rate limit, OAuth, User-Agent rules, deletion duties | Unknown. | UNVERIFIED |

Apply in Phase 0 regardless ([validation.md](validation.md#phase-0-access-applications)). Build
nothing until approval and terms are in hand ([ADR-020](decisions/ADR-020-reddit-official-api-only.md)).

## Later sources: Phase 6 paid add-ons (D5)

Out of scope for Phases 0–5 ([ADR-005](decisions/ADR-005-paid-networks-phase-6.md)). Facts are
recorded only so the adapter interface allows them.

| Source | Fact | Status |
|---|---|---|
| X API | Pay-per-usage with credits and no subscriptions. Post read $0.005 per resource, user read $0.010. Capped at 3 million post reads per monthly billing cycle; more needs Enterprise. Prices "subject to change". Source: https://docs.x.com/x-api/getting-started/pricing | CONFIRMED. The tiers page https://developer.x.com/en/products/x-api returned HTTP 402. |
| Instagram hashtag search | At most 30 unique hashtags in a 7-day period. Needs the "Instagram Public Content Access" feature, `instagram_basic` and a user token from a user with tasks on the connected Page. Source: https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-hashtag-search | CONFIRMED |
| TikTok | The Research API is for qualified, non-commercial researchers only. No commercial search API was found. Source: https://developers.tiktok.com/products/research-api/ | CONFIRMED (Research API). Commercial search: none found. |
| LinkedIn | No official keyword search of public posts for third parties was found. Source: https://learn.microsoft.com/en-us/linkedin/ | None found (UNVERIFIED that none exists) |

### Third-party data providers (risk only)

These scrape networks that don't offer an official search API. **Using them may break those
networks' terms.** Any use needs an ADR, legal review and a feature flag ([RISK-08](risks.md)).

| Provider | Vendor's own claim (checked 2026-12-14) |
|---|---|
| Apify | Free $0 (with $5 of usage a month), Starter $19, Scale $199, Business $999 a month. Example: Instagram Scraper "$2.30 for 1,000 results". https://apify.com/pricing |
| Data365 | Basic €300 a month (1 network, 500,000 credits). Standard €850 a month (3 networks). 1 post = 1 credit, 1 search = 7 credits. https://data365.co/pricing |
| ScrapeCreators | Free 100 credits. Freelance $47 for 25,000 credits. Business $497 for 500,000. Claims TikTok, Instagram, YouTube, Facebook, X and Reddit. https://scrapecreators.com |

## Publishing: Phase 7 only

| Network | App review / access | Scopes | Token lifetime and refresh | Source (checked 2026-12-14) |
|---|---|---|---|---|
| Facebook Pages | "Page Public Content Access" if users don't manage the Page. App review for `pages_manage_posts`: UNVERIFIED. | `pages_manage_posts`, `pages_manage_engagement`, `pages_read_engagement`, `pages_read_user_engagement` (+ `publish_video`) | Long-lived user token about 60 days. No refresh token: re-exchange before expiry, or the user logs in again. Page tokens from a long-lived user token have no expiry date but can be invalidated. | https://developers.facebook.com/docs/pages-api/posts , https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived |
| Instagram | Advanced or Standard access. App review not stated. | `instagram_basic`, `instagram_content_publish`, `pages_read_engagement` (Facebook Login); or `instagram_business_basic`, `instagram_business_content_publish` | Page token or Instagram user token. Limit: the page says both 100 and 50 API-published posts per 24 h (it contradicts itself). Check with `GET /<IG_ID>/content_publishing_limit`. | https://developers.facebook.com/docs/instagram-platform/content-publishing |
| LinkedIn | Community Management API approval: UNVERIFIED. Refresh tokens only for approved Marketing Developer Platform partners. | `w_member_social`; `w_organization_social` (Page admins and content roles) | Access token 60 days. Refresh token 1 year, not extended by refresh. LinkedIn may revoke at any time. Version 202601 sunsets 2027-01-15. | https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api , https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens |
| X | Pay-per-usage (see above). | `tweet.write`, `offline.access` (OAuth 2.0 + PKCE) | Access token 2 hours. Refresh via `POST https://api.x.com/2/oauth2/token`. Refresh-token rotation: UNVERIFIED. OAuth 1.0a retires 2027-03-31. | https://docs.x.com/resources/fundamentals/authentication/oauth-2-0/authorization-code |
| Bluesky | Unknown. | Unknown | Unknown | UNVERIFIED (docs fetch returned empty pages) |
| TikTok | Unaudited clients post **private only** until an audit passes. | `video.publish` (Direct Post enabled) | Access token 2 hours. Refresh token 180 days; each refresh returns a new refresh token, which must replace the stored one. | https://developers.tiktok.com/doc/content-posting-api-get-started , https://developers.tiktok.com/doc/oauth-user-access-token-management |
| YouTube | Whether unverified projects upload as private only: UNVERIFIED. | `youtube.upload` | Google OAuth (lifetimes UNVERIFIED). `videos.insert` costs 1 of a separate 100-a-day allocation. | https://developers.google.com/youtube/v3/docs/videos/insert , https://developers.google.com/youtube/v3/determine_quota_cost |
| Reddit | No API posting: the user posts (PROPOSED). | n/a | n/a | n/a |

Token refresh must survive concurrent use: one refresh at a time per account, under a row lock
([security.md](security.md#oauth-tokens)).

## Platform services

### Claude API

| Item | Fact | Source |
|---|---|---|
| Label model | `claude-haiku-5-5` (Claude Haiku 5.5): $0.10 input / $0.50 output per million tokens for prompts up to 100,000 tokens. | https://platform.claude.com/docs/en/about-claude/models/overview , https://platform.claude.com/docs/en/about-claude/pricing |
| Explanation model | `claude-sonnet-5-5` (Claude Sonnet 5.5): $2 input / $10 output per million tokens. | same |
| Message Batches API | 50% off input and output. Up to 100,000 requests or 256 MB per batch. Most finish within 1 hour; a batch expires at 24 hours. Results kept 29 days. Per-request results: `succeeded`, `errored`, `canceled`, `expired` (the last three aren't billed). Results arrive in any order: match on `custom_id`. | https://platform.claude.com/docs/en/build-with-claude/batch-processing |
| Validated JSON | Structured outputs: `output_config.format` with `type: "json_schema"`. Strict tool use: `strict: true`. Output can still fail the schema when `stop_reason` is `refusal` or `max_tokens`: check `stop_reason` and validate anyway. | https://platform.claude.com/docs/en/build-with-claude/structured-outputs |
| Prompt caching | Minimum 512 tokens for Haiku 5.5 and Sonnet 5.5. Cache reads cost 0.1× base input (Haiku 5.5) and 0.05× (Sonnet 5.5). Writes 1.25× (5 min TTL) or 2× (1 h TTL). | https://platform.claude.com/docs/en/build-with-claude/prompt-caching |
| Rate limits | RPM, ITPM and OTPM per model class and tier. 429 `rate_limit_error` with `retry-after` seconds. | https://platform.claude.com/docs/en/api/rate-limits |
| Errors | 529 `overloaded_error`: temporarily overloaded. 500 `api_error`: don't retry if `x-should-retry: false`. The SDK retries 408, 409, 429 and 5xx twice by default. | https://platform.claude.com/docs/en/api/errors |
| Spend limits | Organisation monthly limit and per-workspace spend limits in the Console (https://platform.claude.com/spending/spend-limits). A reached limit returns HTTP 400 `invalid_request_error`. | https://platform.claude.com/docs/en/api/rate-limits |
| Data retention | Prompts and outputs "not retained by default" (Haiku 5.5 and Sonnet 5.5 aren't on the 30-day list). Batch data is kept 29 days. "Retained data is never used for model training without your express permission." | https://platform.claude.com/docs/en/manage-claude/api-and-data-retention |

Client: the official SDK (`npm:@anthropic-ai/sdk@1.25.0`) in the `label` Edge Function only; `core/` stays SDK-free (ADR-010). It sends the key as `Authorization: Bearer` (checked against a local fake, 2026-12-27). Secret name: `ANTHROPIC_API_KEY`.

Failure mapping: 429 and 529 → retry with backoff, then `rules_only`. 400 spend limit → stop all
AI calls and raise the spend alert. Schema failure → `rules_only` (T-045: no retry yet). See
[architecture.md](architecture.md#ai-stage).

### Supabase

| Item | Free | Pro | Source |
|---|---|---|---|
| Price | $0 | from $25 a month (includes $10 compute credit) | https://supabase.com/pricing |
| Active projects | 2 | n/a | same |
| Database size | 500 MB | 8 GB disk per project | same |
| File storage, egress | 1 GB; 5 GB egress | 100 GB; 250 GB egress | same |
| Auth MAU | 50,000 | 100,000 | same |
| Edge Function invocations | 500,000 a month | 2 million a month | same |
| Auto-pause | **Paused after 1 week of inactivity.** What counts as activity and whether pg_cron keeps a project awake: UNVERIFIED. | Never paused | same; https://supabase.com/docs/guides/platform/billing-faq |
| Daily backups | **Not included.** The docs suggest `supabase db dump` with the CLI. | Daily, kept 7 days | https://supabase.com/docs/guides/platform/backups |
| PITR | Not included | Add-on, $100 a month per 7 days of retention | same |
| Branching | Not included | $0.01344 per branch-hour | https://supabase.com/pricing |
| Edge Functions | 150 s wall clock; 2 s CPU per worker; 256 MB memory; 150 s request idle timeout (504 after); 100 functions | 400 s wall clock; other limits the same | https://supabase.com/docs/guides/functions/limits |
| Cron (pg_cron) | Schedules from every second to once a year. Supabase recommends at most 8 jobs running at once, each under 10 minutes. Free-plan availability: UNVERIFIED (ASSUMED available). | same | https://supabase.com/docs/guides/cron |
| Queues (pgmq) | Exists; plan availability UNVERIFIED. Not used ([ADR-012](decisions/ADR-012-job-runner.md)). | | https://supabase.com/docs/guides/queues |
| Read replicas | Plan UNVERIFIED. `[LATER]`. | | https://supabase.com/docs/guides/platform/read-replicas |
| Status page | https://status.supabase.com/ | | |
| Log retention | UNVERIFIED on Free. Pro: 7 days. | | https://supabase.com/pricing |
| `pg_net`, `pg_trgm`, `pg_cron` extensions | **Local: available, none enabled** (T-004, 2026-12-18, `pg_available_extensions` on `postgres:17.12.0.006`): `pg_cron` 1.6.4, `pg_net` 0.20.4, `pg_trgm` 1.6. **Hosted Free (`murmur-dev`): the same three versions, available, none enabled** (T-005, 2026-12-18, same query through the Supabase connector). Switching one on is a migration in the task that first needs it. | | https://supabase.com/docs/guides/database/extensions , https://www.postgresql.org/docs/17/pgtrgm.html |

**Local development:** `supabase start` needs a container manager compatible with the Docker API
(OrbStack, Docker Desktop, Rancher Desktop, Podman or colima).

From the CLI's own `--help`, version 3.6.0 (the pinned dev dependency), checked 2026-12-16 in T-004:
- `supabase init` creates `supabase/config.jsonc` (JSON with comments; CLI 3 no longer writes
  `config.toml`), `supabase/.gitignore` and `supabase/README.md`. The generated config already sets
  `db.seed.sql_paths` to `["./seed.sql"]`, Postgres `major_version` 17, API port 54321, DB 54322,
  Studio 54323 and the local mail catcher on 54324.
- `supabase db reset`: "Resets a database to current migrations", then runs the seed; `--no-seed`
  skips it, `--sql-paths` overrides the seed files. **Local by default; `--remote` targets the
  linked or a named hosted project.**
- `supabase migration new <name>`: "Create an empty migration script". Local only.
- `supabase gen types`: TypeScript by default (`--lang`), local by default, `--remote` for hosted.
- `supabase start -x <container>` skips containers (gotrue, realtime, storage-api, imgproxy, kong,
  mailpit, postgrest, postgres-meta, studio, edge-runtime, logflare, vector, supavisor).
- `supabase db dump -f <file>` writes a dump (`--data-only`, `--schema`); local by default (T-014).

Run on the local stack in T-004 (2026-12-18): `start`, `db reset` and `gen types` work (see
[development.md](development.md#commands)); the extensions are in the table above. Still UNVERIFIED:
that the reset loads a seed file (none exists until T-007). Sources:
https://supabase.com/docs/guides/local-development ,
https://supabase.com/docs/guides/local-development/cli/getting-started ,
https://supabase.com/docs/guides/api/rest/generating-types

### Vercel (D1)

| Item | Hobby | Source |
|---|---|---|
| Commercial use | **"You shall only use the Services under a Hobby plan for your personal or non-commercial use."** (Terms §4) | https://vercel.com/legal/terms |
| Cron | Once a day at most, ±59 min precision, 100 jobs. "Vercel cannot assure a timely cron job invocation." Not used by Murmur. | https://vercel.com/docs/cron-jobs/usage-and-pricing |
| Functions | 300 s max duration; 2 GB / 1 vCPU; 1 million invocations a month; 4 h active CPU a month | https://vercel.com/docs/functions/limitations , https://vercel.com/pricing |
| Bandwidth | 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1 million CDN requests a month | https://vercel.com/pricing |
| Over a limit | Wait 30 days to use the feature again. Vercel "can pause a Hobby team that exceeds its included usage limits", and a paused team doesn't resume on its own. Hobby can't buy extra usage. | https://vercel.com/docs/plans/hobby , https://vercel.com/docs/limits/fair-use-guidelines |
| Previews | A preview deployment for each push to a non-production branch and for pull requests, with a branch URL. Preview environment variables apply to every non-production branch, so previews can point at the dev Supabase project. | https://vercel.com/docs/deployments/environments , https://vercel.com/docs/environment-variables |
| Git | Hobby can't connect repositories owned by a Git organisation: keep the repo under a personal account. | https://vercel.com/docs/limits |
| Pro | $20 a month per developer seat | https://vercel.com/pricing |

### GitHub

| Item | Fact | Source |
|---|---|---|
| Actions on private repos (Free) | $12 a month of included compute, not a fixed minute count. That is about 2,000 Linux 2-core minutes (estimated at $0.006 a minute). 500 MB artifacts; 10 GB cache per repo. Usage is blocked at the limit unless a payment method is on file. | https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions |
| Branch protection on private repos (Free) | The docs page doesn't say which plans include it. Not needed: the repo is public, and protection on its `main` was switched on through the API on 2026-12-18 (T-005). | UNVERIFIED for private repos; CONFIRMED for this public repo |

### Resend

| Item | Fact | Source |
|---|---|---|
| Free plan | 3,000 emails a month, **100 a day**, 3 domains | https://resend.com/pricing |
| Rate limit | 10 requests a second per team; 429 above it | https://resend.com/docs/api-reference/introduction |
| Idempotency | `Idempotency-Key` header, max 256 characters, honoured for 24 hours. 409 `invalid_idempotent_request` for the same key with a different payload; 409 `concurrent_idempotent_requests`. | https://resend.com/docs/dashboard/emails/idempotency-keys |
| Webhooks | `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`, `email.suppressed`, and more. Signed with Svix (`svix-id`, `svix-timestamp`, `svix-signature`); verify over the raw body. Retries keep the same `svix-id`: dedupe on it. | https://resend.com/docs/dashboard/webhooks/introduction , https://resend.com/docs/webhooks/event-types.md |
| Domain | At least one verified domain (SPF and DKIM records) is required to send. Usually verified within 15 minutes, up to 72 hours. DMARC recommended. | https://resend.com/docs/dashboard/domains/introduction |
| Paid plan prices | UNVERIFIED (not read) | |

The 24-hour idempotency window is shorter than the outbox's retry window. Murmur's own outbox
state is the real duplicate guard ([ADR-013](decisions/ADR-013-alert-outbox.md)).

### Slack

| Item | Fact | Source |
|---|---|---|
| Incoming webhooks | Need a Slack app with Incoming Webhooks enabled. OAuth with the `incoming-webhook` scope returns `incoming_webhook.url`. Each webhook posts to one fixed channel. | https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks |
| Errors | `no_service` (webhook disabled, removed or invalid), `no_active_hooks`, `channel_is_archived`, `action_prohibited`, `invalid_payload`, `invalid_token`, `team_disabled`, `channel_not_found`, returned as HTTP 400, 403 or 404. | same |
| Rate limit | 1 message a second per channel, short bursts allowed; 429 with `Retry-After`. | https://docs.slack.dev/apis/web-api/rate-limits |
| Revocation | The URL is a secret; Slack revokes leaked secrets. Manual revoke: UNVERIFIED. | same |

Murmur treats `no_service`, `channel_is_archived`, `channel_not_found`, `team_disabled` and
`invalid_token` as **"Slack disconnected"**: stop sending and tell the user. Other errors are
retried.

### Claude Code (build tooling)

| Item | Fact | Source |
|---|---|---|
| Project skills | `.claude/skills/<name>/SKILL.md`; Claude loads a skill from its `description`. A skill folder may be a symlink to a directory elsewhere. | https://code.claude.com/docs/en/skills |
| CLAUDE.md | Auto-loaded every session. When CLAUDE.md exists, AGENTS.md isn't read on its own: import it with `@AGENTS.md`. Imports recurse up to four hops and are skipped inside code spans. | https://code.claude.com/docs/en/memory |
| Hooks | `hooks.PostToolUse` with `matcher: "Edit\|Write"`. The event JSON arrives on stdin, with the path at `tool_input.file_path`. Exit 2 sends stderr back to Claude. For PostToolUse the docs say "Shows stderr to Claude; the tool already ran" (CONFIRMED 2026-12-15, and seen working in T-003). | https://code.claude.com/docs/en/hooks , https://code.claude.com/docs/en/hooks-guide |
| Permissions | `permissions.allow`, `ask` and `deny` arrays in `.claude/settings.json` (shared, committed) or `.claude/settings.local.json` (personal, git-ignored). Evaluated deny → ask → allow; the first match wins. `Bash(npm run *)` style wildcards. | https://code.claude.com/docs/en/permissions , https://code.claude.com/docs/en/settings |

## Still unverified: re-check before the phase that needs it

| Fact | Needed by |
|---|---|
| Supabase Free: what counts as activity; whether pg_cron prevents pausing; Free log retention; that the reset loads the seed (`pg_net`, `pg_trgm`, `pg_cron`: available locally and on hosted Free, T-005) | T-007, Phase 2 |
| HN Algolia rate limit and error shapes | T-017 |
| GitHub branch protection on private Free repos | T-005 |
| Bluesky search auth, limits, errors | Phase 4 (first task) |
| Reddit terms, price, deletion duties | Phase 0 application, Phase 4 |
| YouTube `quotaExceeded` shape; exact storage clauses | Phase 4 |
| GDPR articles (EUR-Lex fetch failed); ICO legitimate-interests guidance (403) | [privacy.md](privacy.md), before the Phase 4 beta |
