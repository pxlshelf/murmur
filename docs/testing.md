# Testing

How Murmur proves its requirements and promises. Vitest runs unit tests (T-002, CONFIRMED).
Database tests are SQL files in `supabase/tests/`, written with pgTAP and run by
`npm run test:db` (`supabase test db`) on the local stack (T-007, CONFIRMED). No extra npm
package is needed. Still ASSUMED: Playwright plus an axe check for UI.
Tests sit next to the code they test as `*.test.ts`. A feature is **done** when its tests pass, including its
failure paths ([ai-workflow.md](ai-workflow.md)).

## The `verify` command

One command, no flags: `npm run verify`. It runs, in order, and stops at the first failure:
1. Type check (`next typegen` writes the route types into `.next/`, then `tsc --noEmit`).
2. Quartz lint (`npx eslint -c quartz.eslint.config.mjs .`): the no-raw-values check.
3. Project lint.
4. Unit tests.
5. Contract tests (recorded fixtures; no network).
6. Database tests against the local Supabase stack: RLS, migrations, pipeline and failure paths.

Steps 1–4 and 6 run today (6 since T-007, so `verify` needs `npx supabase start` first); step 5
joins with the first adapter.
CI runs the same command on every pull request ([development.md](development.md#ci)). Until
`verify` exists, run the checks in [handoff.md](handoff.md#verification-commands).

## Pyramid

| Layer | What | Where it runs | Share |
|---|---|---|---|
| Unit | Pure `core/domain`: gate, signals, totals, buckets, weight learning, trend rules, Topic validation | `verify` | Most tests |
| Contract | Each adapter against recorded fixtures (success, empty, 429, 5xx, timeout, malformed, changed shape) | `verify` | Every adapter |
| Database and integration | RLS, migrations, leases, retries, outbox, spend caps, deletion, against local Postgres | `verify` | Every table and stage |
| Fault injection | Dependency down or slow while the rest runs | `verify` | Every R6 path |
| UI | Key flows in a browser at 390 and 1280 px, light and dark, keyboard, axe | `verify` (smoke) and before release (full) | Key screens |
| Evaluation | Scoring and labels against the labelled set | On demand; required for scoring and prompt changes | Every scoring or prompt version |
| Load | Target volume against a staging copy | Phase 5 | Once per major change |

**No test calls a real external API.** Adapters are tested on recorded fixtures; the Claude,
Resend and Slack clients are tested against local fakes that can return each documented error.

## Named tests

Test IDs trace to requirements ([prd.md](prd.md)) and features ([features.md](features.md)).

| ID | Test | Proves | Phase |
|---|---|---|---|
| TST-010 | RLS suite: two workspaces, every table, select/insert/update/delete across workspaces, including joins to global tables and RPCs | R1 (NFR-001), REQ-002, REQ-003 | 1 |
| TST-020 | Restore drill (manual, logged in [operations.md](operations.md#backups-and-restore-drills)) | R2 (NFR-002) | 4 |
| TST-030 | Silent-failure suite: every failure path (adapter, stage, AI, send, deletion) writes a failed `job_runs` row or item status, and the watchdog raises its alert | R3 (NFR-003), NFR-015 | 1–4 |
| TST-040 | Freshness: fixed-clock pipeline run computes the SLI correctly; canary end-to-end in dev | R4 (NFR-004) | 2 |
| TST-050 | Outbox: one alert per Topic and post across re-scores; crash after provider accept → no duplicate email (idempotency key); wrong-Topic guard; permanent error disables the channel | R5 (NFR-005), REQ-050–053 | 4 |
| TST-060 | Fault injection: each source down, AI down, Resend down; inbox and other sources keep working; degraded alert names the missing piece. Sources part built in T-024: `core/pipeline/collect.test.ts` (breaker and budget inside collect), `core/domain/source-health.test.ts` (what the alert names), `supabase/tests/source_health.test.sql` (who may read it) | R6 (NFR-006), REQ-044 | 2–4 |
| TST-061 | AI failure mapping: timeout, 429, 529, 500, invalid JSON, `stop_reason` refusal or `max_tokens`, batch `expired` → `rules_only` with reason | REQ-032 | 3 |
| TST-070 | Health endpoint: 200 when healthy, 503 when the DB is unreachable, `degraded` when watchdog is silent. **Built (T-013):** `core/ops/health.test.ts` for the verdict, `supabase/tests/watchdog.test.sql` for `silent_jobs` and `watchdog_last_ok`, `core/ops/watchdog.db.test.ts` for one alert per problem | R7 (NFR-007) | 1 |
| TST-071 | Load test ([below](#load-test)) | R7, NFR-014 | 5 |
| TST-080 | Spend caps: a call over the Topic or workspace cap is skipped (`skipped_cap`), the post is `rules_only`, the 80% alert fires | R8 (NFR-008), REQ-113 | 3 |
| TST-090 | Re-score from stored inputs and the pinned label gives the same total and bucket, for every scoring version in use | R9 (NFR-009), REQ-035 | 3 |
| TST-100 | Adapter contract suite (per adapter): fixtures for success, empty, 304, 429 with `Retry-After`, 5xx, timeout (hung fixture server), malformed, shape change; only public endpoints. Built for HN in `tests/contract/hn/` (T-017; no 304, because its API has no conditional requests) and RSS in `tests/contract/rss/` (T-018, with 304 and hostile items) | REQ-020–024, NFR-012, NFR-013 | 2 |
| TST-110 | Migrations: all migrations apply to an empty database; each new migration applies to a copy of the previous schema with seed data; the previous app version's queries still pass after an expand migration. **In CI since T-011:** the first part is `supabase start` itself; the second is `scripts/test-new-migrations.sh`. The third part waits for app queries (T-009 onward) | Releases | 1 |
| TST-120 | Evaluation gate: precision, false-positive rate and recall per Topic kind meet the current baseline ([below](#evaluation-set)) | REQ-030–033 | 3 |
| TST-130 | Accessibility: axe check with zero serious violations; keyboard path through each key flow | NFR-010 | 1 |
| TST-140 | Quartz lint passes (in `verify`) | NFR-010 | 1 |
| TST-150 | Secrets: CI secret scan; client bundle contains no service-role key or server env var names; dependency scan has no high or critical findings. Secret and dependency scans run in CI since T-002; the bundle check runs in CI since T-004 (`npm run check:bundle` after the build; names from `.env.example`) | NFR-011 | 1 |
| TST-160 | Prompt injection: posts containing instructions ("ignore previous instructions…", fake JSON, HTML) never change output beyond the schema; free text renders as plain text | NFR-011, NFR-012 | 3 |
| TST-170 | Deletion: after a workspace, account or Topic deletion, verification counts are 0 in every tenant table; audit row written; source deletion purges text within 24 h | REQ-071, REQ-072 | 4 |
| TST-180 | Weight learning: no move below the minimum sample; step ≤ 2 points; weights within 0–40 and sum to 100; revert restores the previous version | REQ-060 | 4 |
| TST-190 | Idempotent stages: run each stage twice on the same input; the second run changes nothing. Built for normalise (T-020): `core/pipeline/collect.db.test.ts` checks that no row is rewritten (`xmin`), proven to fail without the "only if changed" rule. Built for dedupe (T-021): `supabase/tests/dedupe.test.sql` (`ctid`, since it runs in one transaction); its 48 h test was proven to fail without the time window | REQ-025–027 | 2 |
| TST-191 | Concurrency: two runs of a job at once process disjoint items; the job lock lets only one job-level run proceed. Built for `collect` (T-019): `supabase/tests/collect.test.sql` and `core/pipeline/collect.db.test.ts` | Architecture | 2 |
| TST-192 | Retries: fake clock; backoff grows with jitter; exhausted attempts → `dead`; replay resets and logs to `audit_log`. Built for `collect` (T-019): `core/pipeline/collect.test.ts` and `supabase/tests/collect.test.sql` | REQ-112 | 2 |
| TST-193 | Replay: replaying normalise over a range reproduces the same posts; replaying score writes new rows and keeps history. Built for normalise and gate (T-023): `core/pipeline/replay.db.test.ts`; the score part waits for scoring (Phase 3) | REQ-025 | 2 |
| TST-194 | Feature flag flip changes job behaviour on the next run without a deploy. **Built in T-012:** `core/flags.test.ts` flips a flag in the local table between two runs of a fake job | REQ-115 | 1 |
| TST-195 | Gate rules: phrases, case, word boundaries, excludes, competitors. Built in T-022: `core/domain/gate.test.ts`, plus `core/pipeline/gate.test.ts` (which Topics may see a post) and `supabase/tests/gate.test.sql` (saved once, TST-190) | REQ-028 | 2 |
| TST-196 | Scoring units: each signal, missing-signal renormalisation, bucket boundaries 49/50 and 74/75, the worked examples in prd.md | REQ-030, REQ-031 | 3 |
| TST-197 | Auth and workspace flows: sign-up creates workspace and owner; invite, accept, remove; last owner can't be removed | REQ-001–004 | 1 |
| TST-198 | Topic validation and CRUD, including delete removing the Topic's posts from the inbox | REQ-010, REQ-013 | 3 |
| TST-199 | Trend rules (Rising, Hot, Cooling) on fixed series; insights generation stores model and prompt version | REQ-054, REQ-055 | 4 |
| TST-200 | Visual check: key screens at 390 and 1280 px, light and dark, theme override persists, no flash of the wrong theme | NFR-010, REQ-074 | 1 |
| TST-201 | Export contents match the database for a seeded workspace | REQ-070 | 4 |
| TST-202 | Retention job with a fixed clock deletes exactly the expired rows per table. Built for raw payloads (T-027): `supabase/tests/retention.test.sql`, including a forced failure that must record a failed run | REQ-073 | 2 |

## RLS tests

- Seed workspaces A and B, users `a@test` (owner of A) and `b@test` (owner of B), plus a member
  of A.
- For **every** tenant table: as `a@test`, assert zero rows from B on select; insert, update and
  delete targeting B fail. Repeat as an anonymous user.
- Global content: `a@test` can read a post only if one of A's Topics links it.
- RPCs and `security definer` functions: called with B's IDs as `a@test`, they return nothing or
  an error.

**Since T-012** the suite covers six tables (T-010 added `job_runs` and `audit_log`, T-012
`feature_flags`): `job_runs` has no workspace column, so it is checked
as a system table (signed-in users and visitors see and change nothing). `supabase/tests/audit.test.sql`
checks each membership action writes its audit row and that the log is append-only.

**Built in T-008:** `supabase/tests/rls.test.sql`, run by `npm run test:db` (so by `verify` and
CI). In plain words:
- It signs in as `a@test` and as a signed-out visitor, and tries to read, add, change and delete
  Workspace B's rows in every table. Every try must touch zero rows.
- A control check first proves `a@test` does see Workspace A's rows, so a zero means "blocked",
  not "the test is broken".
- **Adding a table?** Add one line to `rls_tables` at the top of the file: the table, the column
  holding its workspace ID, and an update that would change a row. If you forget, the meta-test
  fails ("every table in public is in the RLS suite"). A table with RLS off fails too.
- Proven both ways (2026-12-18): with the read policy on `workspaces` loosened to `using (true)`,
  the suite failed with "a@test cannot read workspace B rows in workspaces"; with an untested
  table added, the two meta-tests failed. Both passed again once undone.
- Still to come: the global-content check (posts), when posts exist in Phase 2.
- A new tenant table without a test fails CI: a meta-test lists every table with RLS enabled and
  checks each appears in the RLS suite.

## Evaluation set

Owner: `[OPEN] OD-07` (who labels). Recommended: the founder labels, and a second person labels a
50-post overlap to measure agreement.

- **Content:** at least 100 posts per Topic kind (300 total), collected from real sources for 3
  test Topics (one per kind), with no personal data beyond what the post itself shows. Stored as
  fixtures in `tests/eval/` with their raw payloads.
- **Labels per post:** relevant (yes/no), intent (one of the five, or none), and the bucket a
  human expects (Act now, Review, FYI).
- **Metrics** (formulas in [metrics.md](metrics.md#quality-metrics)):
  - Precision of Act now = Act now posts a human also marked Act now ÷ all Act now posts.
  - False-positive rate = posts scored Act now or Review that a human marked FYI or irrelevant ÷
    posts scored Act now or Review.
  - Recall = human-labelled Act now posts that Murmur scored Act now ÷ all human-labelled Act now
    posts. Measured on the labelled sample, **never from clicks**.
  - Intent accuracy and per-label confusion matrix.
- **Gate:** a scoring or prompt version ships only if precision and recall don't drop more than
  2 points against the current baseline on any Topic kind (TST-120). The first baseline is
  recorded when Phase 3 closes.

## Load test

Phase 5, against a staging copy (never production). Target volume is set from Phase 4
measurements (ASSUMED starting point: 1,000 workspaces × 2 Topics × 300 posts a day). It checks
inbox p95 < 1 s (NFR-014), job batches finishing within Edge Function limits, and outbox
throughput.

## Quality gates per phase

| Phase | Gate |
|---|---|
| 1 | `verify` green in CI on `main`; TST-010, 070, 110, 130, 140, 150, 194, 197, 200 pass |
| 2 | + TST-030, 040, 060 (sources), 100, 190–193, 195, 202 |
| 3 | + TST-061, 080, 090, 120 (first baseline), 160, 196, 198 |
| 4 | + TST-020 (DRILL-01), 050, 060 (full), 170, 180, 199, 201 |
| 5 | + TST-071; all of the above green for 30 days |
