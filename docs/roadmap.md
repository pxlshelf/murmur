# Roadmap

Gated phases, **no dates** (`[OPEN] OD-01`: the pitch gives 8 weeks, 16 weeks and about 40
days; none is evidence-based). A phase advances when its **quality, reliability and validation
gates** are met, not when its features exist. Security, privacy, testing and observability start
in Phase 1.

Every requirement ID below is in [prd.md](prd.md); features in [features.md](features.md); tests
in [testing.md](testing.md).

## Phase 0: Discovery and validation (founder work; runs alongside Phase 1)

- **Objective:** evidence that the problem, the ICPs and willingness to pay are real; access
  applications filed; a labelled seed evaluation set.
- **Scope:** interviews, concierge test, access applications (Reddit, Meta, LinkedIn, TikTok,
  YouTube quota audit if needed), the evaluation set. Plan: [validation.md](validation.md).
- **Exclusions:** no product code depends on Phase 0 outcomes except the evaluation set (needed
  for Phase 3).
- **Deliverables:** interview notes and synthesis; application receipts; 300 labelled posts.
  Requirements: none (validation work). Hypotheses H-001 to H-006.
- **Dependencies:** none. **Risks:** RISK-01, RISK-02, RISK-04.
- **Exit gate and evidence:** ≥ 10 interviews per [validation.md](validation.md#phase-0-interview-plan)
  with a written synthesis; every application submitted (dated receipts); evaluation set labelled
  with its agreement score. `[OPEN] OD-07` (who labels) closed.

## Phase 1: Foundation

- **Objective:** a deployable, tested skeleton: app, design system, auth, tenancy with RLS, CI,
  environments, logging.
- **Scope:** T-001 to T-014 below.
- **Exclusions:** no sources, scoring, AI or alerts.
- **Requirements:** REQ-001, REQ-002, REQ-003, REQ-004, REQ-074, REQ-114, REQ-115, NFR-001,
  NFR-010, NFR-011, NFR-015; groundwork for NFR-007 (health endpoint).
- **Dependencies:** Phase 0 needn't be finished. Founder accounts: GitHub, Vercel, Supabase.
- **Tests:** Phase 1 gate in [testing.md](testing.md#quality-gates-per-phase).
- **Risks:** RISK-06 (Quartz gaps), RISK-07 (free-tier limits), RISK-12 (agent drift).
- **Exit gate and evidence:** `verify` green in CI on `main`; RLS suite (TST-010) covers every
  table; a preview deployment wired to `murmur-dev` reviewed by the founder; both themes checked
  at 390 and 1280 px (screenshots in the PR); ADR-016 records the backup gap.

### Phase 1 tasks

Each task is one session and one pull request. "Done-check" is the command or click-path that
proves it.

| Task | What | IDs | Files / modules | Depends on | Done-check |
|---|---|---|---|---|---|
| T-001 | **App skeleton and Quartz install.** Next.js App Router (TypeScript strict, Tailwind v4, `@/` alias, shadcn init). Run the Quartz installs exactly as in [design-system.md](design-system.md#install-phase-1-t-001-not-before): theme, lint, and the components for the shell (button, badge, status, empty-state, skeleton, alert, toast, segmented-control, field, input, select, switch, tabs, sheet, item, table, filter-bar, data-list, command, pagination, stat, chip, chart). `body.quartz` with `QuartzPortalProvider` and one `Toaster`; the page shell; empty `styles/murmur-theme.css`; `components/murmur/meaning.ts` with the meaning map. Record whether a Sidebar component exists (`OD-18`). Commit Quartz's files untouched. | FEAT-002, NFR-010 | `app/layout.tsx`, `app/page.tsx`, `components/quartz/**` (installed), `lib/quartz/**` (installed), `quartz.eslint.config.mjs`, `styles/murmur-theme.css`, `components/murmur/meaning.ts`, `package.json` | none | `npm run build` succeeds; `npx eslint -c quartz.eslint.config.mjs .` exits 0; `npm run dev` → the shell renders at 390 and 1280 px; `git diff --stat` shows Quartz files only as added |
| T-002 | **One `verify` command and CI.** `npm run verify` = type check + Quartz lint + project lint + tests (Vitest, one placeholder test). GitHub Actions runs `verify` on every PR and on `main`; secret scan and dependency scan (high and critical fail the build). | NFR-011, TST-140, TST-150 | `package.json` scripts, `.github/workflows/ci.yml`, `vitest.config.ts` | T-001 | `npm run verify` exits 0 locally; a PR shows the CI check green; a deliberate raw colour in a test branch makes CI fail |
| T-003 | **Claude Code guardrails.** Confirm the Quartz skill is at `.claude/skills/quartz/SKILL.md` (link it there if not; one copy only). `.claude/settings.json`: PostToolUse hook (`Edit\|Write`) running lint and the type check on the edited file; permission allowlist for `npm run verify`, tests, local Supabase and git read commands; production and destructive commands stay prompt-only ([development.md](development.md#claude-code-setup)). | ([ai-workflow.md](ai-workflow.md)) | `.claude/settings.json`, `scripts/hook-check.sh` | T-002 | In a new Claude Code session, `/skills` (or the skills list) shows `quartz`; an edit that adds a raw colour gets hook feedback; `npm run verify` runs without a prompt; `git push` still prompts |
| T-004 | **Local sandbox.** Supabase CLI (`supabase init`, local stack in Docker per [ADR-015](decisions/ADR-015-local-sandbox.md)); type generation script; `.env.example` with variable names only. Confirm the UNVERIFIED CLI commands and extensions (`pg_net`, `pg_trgm`, `pg_cron`) and record them in [integrations.md](integrations.md#supabase). The seed moved to T-007 (founder, 2026-12-18): no tables to seed yet. | NFR-011 | `supabase/config.jsonc`, `scripts/gen-types.mts`, `.env.example`, `.gitignore` | T-002 | `supabase start` then the reset command runs cleanly; `npm run gen:types` writes types; `.env*` except `.env.example` is git-ignored (`git check-ignore .env.local`) |
| T-005 | **Git, environments and previews.** Founder creates the Vercel Hobby project (personal account) and Supabase `murmur-dev` (Free). Preview env vars → `murmur-dev`; Production gets none until `murmur-prod` exists at Phase 4 entry ([ADR-022](decisions/ADR-022-prod-project-later.md)). A minimal `GET /api/health` that names the project. Protect `main` with the required CI check (the repo is public, so OD-16 doesn't apply). Document results in [development.md](development.md). | NFR-011 | `app/api/health/route.ts`, `lib/server/project-ref.ts`, `docs/development.md`, Vercel and GitHub settings | T-002, T-004 | A PR shows a Vercel preview link; the preview's `/api/health` reports the `murmur-dev` project ref; merging without green CI is blocked |
| T-006 | **Theme (D6).** Cookie `murmur-theme` (`system`, `light`, `dark`); pre-paint script for `system`; `ThemeSwitch` in settings. | REQ-074, FEAT-002, TST-200 | `app/layout.tsx`, `components/murmur/theme-switch.tsx`, `app/settings/appearance/page.tsx` | T-001 | Toggle the OS theme with `system` selected: the app follows with no flash on reload; choose Dark, reload: stays dark; TST-200 screenshots in the PR |
| T-007 | **Tenancy schema.** Migrations for `workspaces`, `workspace_members`, `workspace_invites`; `is_member()`; RLS policies; a sign-up trigger creating a workspace and owner ([ADR-023](decisions/ADR-023-signup-trigger.md)); invite, accept, remove and role functions. `supabase/seed.sql` (moved from T-004): users `a@test` and `b@test`, workspaces A and B, and `c@test` as a second member of A. | REQ-002, REQ-003, NFR-001, FEAT-001 | `supabase/migrations/*`, `supabase/seed.sql`, `supabase/tests/tenancy.test.sql` (no `core/domain/workspace.ts`: the rules live in the database; T-009 adds app code if it needs any) | T-004 | Reset the local DB: migrations apply cleanly and the seed loads; TST-197 (database part) passes |
| T-008 | **RLS test suite.** TST-010 harness with two workspaces, plus the meta-test that fails when a table with RLS has no test. | NFR-001, TST-010 | `supabase/tests/rls.test.sql` (pgTAP, beside the other database tests) | T-007 | `npm run verify` runs the RLS suite; removing a policy in a scratch branch makes it fail |
| T-009 | **Auth and workspace UI.** Sign in (email link + Google, ADR-024), sign out, workspace switcher, members page with invite, role change, remove. | REQ-001, REQ-003, REQ-004, FEAT-001 | `app/(auth)/*`, `app/settings/members/*`, `lib/server/auth.ts` | T-007, T-008 | Click-path on the preview: sign up → workspace exists → invite a second email → accept → switch → remove → access lost; TST-197 passes |
| T-010 | **Logging, run records and audit.** Structured logger with correlation IDs; `job_runs` and `audit_log` tables and helpers; audit writes for account and membership actions. | NFR-015, REQ-114, FEAT-014 | `core/log.ts`, `core/pipeline/run.ts`, `supabase/migrations/*` | T-007 | Unit tests for the logger (no PII fields); TST-030 (first part): a failing fake job writes a failed `job_runs` row |
| T-011 | **Migration safety and DB deploy.** TST-110 in CI (apply all migrations to empty; apply the new migration to the previous schema with seed data); `deploy-db` workflow (manual dispatch), for `murmur-dev` now and `murmur-prod` from Phase 4 (ADR-022). Taken before T-009 (founder, 2026-12-18). | TST-110 | `.github/workflows/deploy-db.yml`, `scripts/test-new-migrations.sh`, `.github/workflows/ci.yml` | T-005, T-007 | CI runs TST-110; a dry run of `deploy-db` against `murmur-dev` succeeds |
| T-012 | **Feature flags.** `feature_flags` table, server and job helper with a short cache. | REQ-115, TST-194 | `core/flags.ts`, `supabase/migrations/*` | T-010 | TST-194 passes |
| T-013 | **Health and operator alerts.** `GET /api/health`; operator Slack helper (`OPS_SLACK_WEBHOOK_URL`); `watchdog` Edge Function skeleton on pg_cron (checks only "job silent" for now). | NFR-007, NFR-003, TST-070 | `app/api/health/route.ts`, `core/ops/alert.ts`, `supabase/functions/watchdog/*` | T-010, T-012 | TST-070 passes; stopping the watchdog schedule on dev makes health report `degraded` and posts one operator alert |
| T-014 | **Backup gap procedure.** Manual pre-migration dump script (writes outside the repo, encrypted) and its runbook step; confirm ADR-016. | NFR-002 | `scripts/db-dump.sh`, `docs/operations.md` | T-004, T-011 | Running the script against local writes an encrypted dump outside the repo; restoring it into a fresh local stack passes TST-010 |

## Phase 2: Listening engine

- **Objective:** posts flow in reliably from HN and RSS: stored, normalised, deduplicated,
  grouped and gated, with source isolation, retries, dead letters, source health, a canary and a
  measured freshness SLI.
- **Scope:** T-015 to T-027.
- **Exclusions:** scoring, AI, inbox ranking, alerts, YouTube, Bluesky, Reddit.
- **Requirements:** REQ-020, REQ-021, REQ-025, REQ-026, REQ-027, REQ-028, REQ-044, REQ-045,
  REQ-073 (raw payloads), REQ-110, REQ-111, REQ-112, NFR-003, NFR-004, NFR-006, NFR-012, NFR-013.
- **Dependencies:** Phase 1 exit. Re-verify the HN Algolia facts (T-017).
- **Tests:** Phase 2 gate in [testing.md](testing.md#quality-gates-per-phase).
- **Risks:** RISK-03, RISK-07, RISK-09.
- **Exit gate and evidence:** on `murmur-dev`, 7 consecutive days with the canary fresh;
  freshness p95 < 3 h for HN and RSS (measured, from `job_runs`); every injected source failure
  visible in source health within one cycle; zero unexplained dead letters; DB size growth per day
  measured and the 500 MB runway computed.

### Phase 2 tasks

| Task | What | IDs | Files / modules | Depends on | Done-check |
|---|---|---|---|---|---|
| T-015 | **Shared core and HTTP client.** `core/` runs in Node and in Edge Functions (Deno); `core/http` with mandatory timeouts, retry with jitter and breaker hooks. Record the build approach in [ADR-010](decisions/ADR-010-modular-monolith.md). | NFR-013, FEAT-004 | `core/http/*`, `supabase/functions/_shared/*` | Phase 1 | A test calls a hung fixture server and times out; the same `core` module imports in a local Edge Function (`supabase functions serve`) |
| T-016 | **Content schema.** Migrations: minimal `topics` and `topic_sources`, `raw_payloads`, `posts`, `post_engagement`, `stories`, `topic_posts`, `source_state`; RLS and TST-010 cases for each. | REQ-025, NFR-001 | `supabase/migrations/*`, `tests/rls/*` | T-015 | TST-010 and TST-110 pass with the new tables |
| T-017 | **Adapter interface and HN adapter.** The interface from [architecture.md](architecture.md#source-adapters); contract-test kit with recorded fixtures; HN adapter (Algolia, verify its docs first). | REQ-020, FEAT-004, TST-100 | `core/adapters/types.ts`, `core/adapters/hn/*`, `tests/contract/hn/*` | T-016 | TST-100 for HN passes on all fixture cases |
| T-018 | **RSS adapter.** Generic RSS and Atom; Google News RSS behind flag `source.google_news_rss`; conditional GET with ETag and Last-Modified. | REQ-021, TST-100 | `core/adapters/rss/*`, `tests/contract/rss/*` | T-017 | TST-100 for RSS passes, including 304 → no rows |
| T-019 | **Job runner and `collect`.** pg_cron schedule → Edge Function; advisory lock; item leases with `SKIP LOCKED`; backoff with jitter; dead letters; `job_runs`. | REQ-025, NFR-003, TST-191, TST-192 | `core/pipeline/*`, `supabase/functions/collect/*`, `supabase/migrations/*` (schedules) | T-017, T-018 | TST-191 and TST-192 pass; on local, the cron schedule collects seeded Topics |
| T-020 | **Normalise.** Canonical URL, plain text, language, engagement snapshot; idempotent upsert. | REQ-026, TST-190 | `core/pipeline/normalise.ts`, adapters' `normalise` | T-019 | TST-190 passes for normalise |
| T-021 | **Dedupe and stories.** URL hash; near-duplicate titles within 48 h (trigram similarity ≥ 0.8: PROPOSED). | REQ-027 | `core/pipeline/dedupe.ts`, `supabase/migrations/*` (index) | T-020 | Fixture set with known duplicates groups correctly; TST-190 passes for dedupe |
| T-022 | **Relevance gate.** Keywords, excludes, competitors → `topic_posts` (`matched`); gate counts in `job_runs`. | REQ-028, TST-195 | `core/domain/gate.ts`, `core/pipeline/gate.ts` | T-021 | TST-195 passes |
| T-023 | **Replay and backfill.** `replay --stage … --from … --to …` from raw payloads; sandbox-only guard. | REQ-025, REQ-112, TST-193 | `scripts/replay.ts`, `core/pipeline/replay.ts` | T-022 | TST-193 passes; running replay against a prod URL refuses without an explicit flag |
| T-024 | **Breaker, rate budget and source health.** `source_state` logic; operator source-health view; user Sources page; `DegradedAlert` in the shell. | REQ-044, REQ-045, REQ-110, NFR-006, FEAT-013 | `core/pipeline/breaker.ts`, `app/sources/*`, `app/ops/sources/*`, `components/murmur/degraded-alert.tsx` | T-019 | TST-060 (sources part) passes; forcing HN fixtures to 500 shows "Down" within one cycle and the alert names it |
| T-025 | **Canary, freshness SLI and symptom alerts.** System workspace and canary Topic; freshness SLI query; watchdog alerts: freshness, source down, dead letters, canary stale. | REQ-111, NFR-004, NFR-003, TST-040 | `supabase/migrations/*_canary_and_symptoms.sql` (the canary is a migration so it reaches murmur-dev; the SLI is the SQL function `freshness_p95`), `core/ops/watchdog.ts` | T-024 | TST-040 passes; on dev the canary is fresh and a stopped source triggers one operator alert |
| T-026 | **Dead-letter view and replay action.** Operator list with reason; replay with `audit_log`. | REQ-112, FEAT-014 | `app/ops/dead-letters/*`, `components/murmur/replay-button.tsx` | T-019, T-010 | Click-path: force a parse error → item appears → **Replay** after fixing → item completes; audit row exists |
| T-027 | **Retention and size watch.** Retention job for raw payloads (30 days, `OD-15`); daily DB size check at 70%. | REQ-073, TST-202 | `supabase/functions/retention/*`, `core/pipeline/retention.ts` | T-019 | TST-202 passes for raw payloads; the size alert fires on a lowered test threshold |
| T-028 | **Paused (founder, 2026-12-19): no more sign-in methods for now.** Built on branch `t-028-claude-sign-in` (PR #16, closed; reopen to resume). **Sign in with Claude.** Add Claude as a custom OIDC provider in Supabase (test mode until Anthropic's review); a "Continue with Claude" button. Confirm the details in Anthropic's docs first. | REQ-001, ADR-024 | `app/sign-in/*` | T-009 | Founder signs in with Claude on the preview; email link and Google still work |

## Phase 3: Core product

- **Objective:** a ranked, explainable, cost-bounded inbox.
- **Scope:** Topic management UI; rules scoring; AI labels with validation and `rules_only`
  fallback; buckets; ranked inbox; post detail with why and next step; feedback; spend caps;
  reproducible scores; client hunting.
- **Exclusions:** alerts, digest, insights, weight learning, new sources.
- **Requirements:** REQ-010, REQ-012, REQ-013, REQ-029, REQ-030, REQ-031, REQ-032, REQ-033,
  REQ-034, REQ-035, REQ-040, REQ-041, REQ-042, REQ-043, REQ-113, NFR-008, NFR-009.
- **Dependencies:** Phase 2 exit; the Phase 0 evaluation set; Claude API key for dev with a
  Console spend limit.
- **Risks:** RISK-05, RISK-10, RISK-11.
- **Exit gate and evidence:** evaluation baseline recorded (TST-120); on the evaluation set,
  ≥ 7 of 10 Act now posts judged useful by the labeller (H-002, measured on the labelled set, not
  user clicks); TST-080 and TST-090 green; AI cost per Topic per day measured on dev and within
  the cap; Topic setup timed under 5 minutes with 3 test users.
- **Tasks:** the full list is written when Phase 2 closes. **Founder (2026-12-24):** start the
  two smallest visible steps now, while the canary collects the Phase 2 evidence:

| Task | What | IDs | Files / modules | Depends on | Done-check |
|---|---|---|---|---|---|
| T-029 | **Topics page.** List, create and delete Topics in the current workspace; validation once in `core/domain/topic.ts`; one live Topic per name; every Topic collects from Hacker News. Not yet: editing, guided setup (REQ-012), choosing sources and RSS feeds (REQ-013). | REQ-010, TST-198 (validation) | `app/topics/*`, `core/domain/topic.ts`, migration `*_topic_name_unique.sql` | T-022 | Create a Topic, see its HN source due; a keyword equal to an exclude and a repeated name are refused; delete asks first and the Topic stops collecting |
| T-030 | **Plain inbox.** The current workspace's matched posts, newest first, with the Topic and a link to the original. No scores, buckets or AI yet. | REQ-040 (unranked first step) | `app/page.tsx` | T-029 | A new Topic's matches show up after the next collect and process runs; a deleted Topic's posts don't |
| T-031 | **Rules scoring, the calculation.** Scoring v1 as one pure function: six signals, weights per Topic kind, missing signals renormalised, buckets; rules only when there is no AI label. Started early by the founder (2026-12-25). | REQ-030, REQ-031 | `core/domain/score.ts` | T-030 | Unit tests match the spec's worked examples (92 and 88) and the 49/50, 74/75 boundaries |
| T-036 | **Edit a Topic.** Row menu → Edit with the create form's checks; a trigger sends the Topic's matches back to the score step, which re-scores those that still fit and unmatches the rest (new stage `unmatched`). No re-search of old posts. | REQ-010 (edit) | `app/topics/*`, `core/pipeline/score.ts`, `core/pipeline/process.ts`, `supabase/migrations/*_topic_edit.sql` | T-029, T-032 | After an edit, a match that no longer fits leaves the inbox within 5 minutes |
| T-037 | **Cleanup.** Phone-width (390 px) check of the inbox, post and Topics pages; fix what breaks. End the dev `Date.now()` warning. | None (upkeep) | `app/posts/[id]/page.tsx`, `lib/server/supabase.ts` | T-036 | No page scrolls sideways at 390 px; the dev overlay shows no issue |
| T-038 | **RSS feeds per Topic.** Topic form: Hacker News on or off and RSS feed URLs; each new feed fetched once to check it; feed fetches refuse private addresses after DNS and on every redirect. No Google News choice yet. | REQ-013 | `core/domain/topic.ts`, `core/adapters/rss/adapter.ts`, `lib/server/feed-check.ts`, `app/topics/*`, `supabase/functions/collect/index.ts` | T-036 | A working feed saves and is collected within the hour; a non-feed, an unknown site and a private address are refused with the reason |
| T-039 | **Fixed address.** Record that production (`pxlshelf-murmur.vercel.app`) runs on `murmur-dev` until `murmur-prod` exists. Docs only. | NFR-011 | `docs/decisions/ADR-022-prod-project-later.md`, `docs/development.md` | T-038 | Production `/api/health` shows the `murmur-dev` ref |
| T-040 | **Inbox filters and paging.** Topic picker, a switch between Act now and Review and FYI with counts, 50 posts a page; filters in the URL. No search, source, intent or date filters yet. | REQ-040, REQ-041 (part) | `app/page.tsx`, `app/inbox-filters.tsx`, `core/domain/inbox.ts` | T-038 | Picking a Topic shows only its posts and its counts; page 2 shows posts 51 on; an unknown Topic in the URL goes back to the plain inbox |
| T-041 | **Match preview.** "Preview matches" in the Topic form: the typed terms tried on the last 7 days of the workspace's own feeds and matches, count and 5 examples. No suggestions or wizard yet. | REQ-012 (part) | `app/topics/*`, `core/domain/gate.ts`, migration `*_match_preview.sql` | T-038 | Typing a keyword and pressing it shows how many recent posts match; an exclude word removes its posts; another workspace's posts never count |
| T-042 | **Retention sized for the Free database.** Raw payloads kept 7 days (OD-15 changed), never-matched gated posts 7 days, empty stories with them; matches and posts with feedback kept. | REQ-073, TST-202 | migration `*_retention_7_days.sql` | T-027, T-041 | Measured growth recorded; the retention test passes with a fixed clock; on murmur-dev the next 03:00 run deletes the old rows and the size stops climbing |
| T-043 | **Per-feed counts.** The Topics page lists each RSS feed with its 7-day inbox and Review-or-higher counts. | REQ-013 (support) | `app/topics/page.tsx`, migration `*_feed_counts.sql` | T-038, T-042 | A noisy feed shows many inbox posts and few at Review; a quiet feed shows zeros; another workspace's feeds never show |
| T-044 | **Bluesky collector (pulled forward from Phase 4, founder 2026-12-27).** Public search per keyword, no account, paged with `until`; "Collect from Bluesky" in the Topic form. No engagement refresh yet. | REQ-023, TST-100 | `core/adapters/bluesky/*`, `tests/contract/bluesky/*`, `core/pipeline/collect.ts`, `app/topics/*` | T-019, T-038 | TST-100 for Bluesky passes; on murmur-dev a Topic with Bluesky ticked gets Bluesky posts within the hour |
| T-046 | **Threads collector (founder 2026-12-28, ADR-029).** Keyword search per keyword, newest first, paged with `until`; "Collect from Threads" in the Topic form, off by default; token in `THREADS_ACCESS_TOKEN`. No engagement, no deletion check, no token refresh yet. | REQ-023, TST-100 | `core/adapters/threads/*`, `tests/contract/threads/*`, `core/pipeline/collect.ts`, `app/topics/*`, migration `*_threads_source.sql` | T-044 | TST-100 for Threads passes; with a token on murmur-dev, a Topic with Threads ticked collects the owner's matching posts within the hour (public posts after Meta approves) |
| T-045 | **AI labels.** One `label` job every 10 min: Batch API with Haiku 5.5, best rules score first under the daily caps; a good label re-scores the post; failures stay rules only with the reason. No explanations, alerts or cap notice yet. | REQ-032, R8, TST-080 (caps), TST-160 (prompt side) | `core/ai/label.ts`, `core/pipeline/label.ts`, `supabase/functions/label/*`, migration `*_ai_labels.sql` | T-032, T-033 | With the key set on murmur-dev, scored posts get labels within the hour and some reach Act now; a Topic's spend stays under $0.10 a day |
| T-035 | **Feedback buttons.** `feedback` table (one vote per member per topic post, with the score it judged), `set_feedback()`, Useful / Not useful on the post page. History in `events` and learning are later. | REQ-043 (vote part) | `supabase/migrations/*_feedback.sql`, `app/posts/[id]/*` | T-034 | A vote is saved once per person, changing it updates the row, and nobody can vote in another workspace (TST-010) |
| T-034 | **Post detail with why.** `/posts/[id]`: score, bucket, Topic, post text, link to the original, and per signal a plain reason and its points; inbox rows link here. No AI, no new tables. | REQ-042 (rules-only part) | `app/posts/[id]/page.tsx`, `core/domain/score.ts`, `app/page.tsx` | T-032 | Every scored post's page names why each signal scored what it did |
| T-033 | **Re-scoring and the FYI list.** Hourly `engagement` job: refresh young HN posts' engagement and queue re-scores (an unchanged total adds no row); FYI listed below the inbox (founder, 2026-12-25). | REQ-029 | `core/pipeline/engagement.ts`, `supabase/functions/engagement/*`, `supabase/migrations/*`, `app/page.tsx` | T-032 | A post whose engagement rises moves up a bucket within the hour after its refresh |
| T-032 | **Scores in the inbox.** `scores` table (append-only) and `topic_posts` bucket and score; a score step (in `process` until labelling exists) that scores matched posts rules-only (Reach from the 14-day HN baseline, Speed from velocity); the inbox shows Act now, then Review, by score. | REQ-030, REQ-031, REQ-040, TST-090 | `supabase/migrations/*`, `core/pipeline/score.ts`, `core/pipeline/process.ts`, `app/page.tsx` | T-031 | A new HN match gets a score within 5 minutes of matching; re-running the job adds no rows (TST-090) |

## Phase 4: Beta

- **Objective:** 5–10 beta teams use Murmur weekly without a nudge; every SLI live.
- **Scope:** outbox alerts (email, Slack) and digest; weekly insights and trends; YouTube,
  Bluesky, Reddit (if approved); weight learning; export and deletion; source-deletion
  propagation; full retention; Supabase Pro and Vercel Pro per `OD-11` and `OD-04`; first restore
  drill; privacy notice.
- **Requirements:** REQ-011, REQ-022, REQ-023, REQ-024, REQ-050, REQ-051, REQ-052, REQ-053,
  REQ-054, REQ-055, REQ-060, REQ-070, REQ-071, REQ-072, REQ-073, NFR-002, NFR-005, NFR-016.
- **Dependencies:** Phase 3 exit; upgrade ADRs accepted; Resend domain verified; privacy notice
  reviewed ([privacy.md](privacy.md)); Google News RSS turned off or removed (OD-19: its feeds
  allow personal, non-commercial use only).
- **Risks:** RISK-01, RISK-02, RISK-04, RISK-07, RISK-13.
- **Exit gate and evidence:** DRILL-01 passed and logged; 4 weeks of beta with R1–R9 SLIs
  reported weekly; the gate hypotheses measured (H-002 to H-005 in [validation.md](validation.md));
  no product-market-fit claim is made from the beta.
- **Tasks:** written when Phase 3 closes.

## Phase 5: Commercial readiness

- **Objective:** safe to charge money.
- **Scope:** security and privacy review; load test (TST-071); production SLOs and the error-budget
  policy in force; billing; onboarding; support; production deploy hardening.
- **Requirements:** REQ-080, REQ-081, REQ-082, NFR-007, NFR-014.
- **Dependencies:** `OD-05`, `OD-06`, `OD-09` decided.
- **Exit gate and evidence:** 30 days of R1–R9 within target in production; load test report;
  review findings closed; legal sign-off on the privacy notice and terms (external, not by an
  agent).

## Phase 6: Expansion

- **Objective:** grow coverage and value where evidence supports it.
- **Scope:** paid add-on sources (X, Instagram, TikTok, LinkedIn: D5), benchmarks, smart starts.
- **Requirements:** REQ-090, REQ-091, REQ-092.
- **Gate to start each item:** validation evidence (users asking, willing to pay the add-on
  price) and an ADR per source covering terms, cost and the Phase 6 add-on price.

## Phase 7: Publishing

- **Objective:** approved posts to users' own accounts through official APIs.
- **Scope:** account connections, token refresh, drafts, approval, idempotent publish queue,
  results, targeting where networks support it.
- **Requirements:** REQ-100, REQ-101, REQ-102, REQ-103, REQ-104, REQ-105.
- **Dependencies:** app reviews and audits (Meta, LinkedIn, TikTok, YouTube) filed in Phase 0;
  facts in [integrations.md](integrations.md#publishing-phase-7-only) re-verified.
- **Exit gate:** no unapproved post can publish (test); token refresh survives concurrency (test);
  10 teams publishing for 4 weeks.
