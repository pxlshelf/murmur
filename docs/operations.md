# Operations

How Murmur runs: environments, deploys, SLOs, alerts, runbooks, backups and costs. The R1–R9
targets themselves live in [prd.md](prd.md#reliability-promises-r1r9). Release mechanics live in
[releases.md](releases.md). Operator today: the founder.

## Environments

Supabase Free allows **2 active projects** ([integrations.md](integrations.md#supabase)), so:

| Environment | Database | Web app | Data | Who uses it |
|---|---|---|---|---|
| local | Supabase CLI stack in Docker ([ADR-015](decisions/ADR-015-local-sandbox.md)) | `next dev` | Seed data only (fake workspaces, Topics, recorded source fixtures) | Coding agents, the founder |
| dev | Supabase project `murmur-dev` (Free) | Vercel preview deployments (Preview env vars point here) | Seed data plus live collection for test Topics | PR review click-through |
| prod | Supabase project `murmur-prod`, created at Phase 4 entry on Pro ([ADR-022](decisions/ADR-022-prod-project-later.md)); until then production has no database | Vercel production (`main`) | Real users | Users |

Rules:
- Production keys never live in local `.env` files or agent sessions. They exist only in Vercel
  (Production scope), Supabase function secrets for `murmur-prod`, and GitHub Actions secrets for
  the deploy workflow.
- Preview deployments always use `murmur-dev` (Vercel Preview-scoped variables).

## Deploy

Order for every release (expand-first, so the running version never breaks;
[releases.md](releases.md#migrations-expand-migrate-contract)):

1. CI `verify` green on the PR, founder clicked through the preview, PR merged to `main`.
   **If the migration is risky** (it drops, renames or rewrites data) and the plan has no
   automatic backups (Phases 1–3), take a dump first:
   [Manual dump and restore](#manual-dump-and-restore).
2. **Migrations**: the `deploy-db` GitHub workflow (`.github/workflows/deploy-db.yml`, T-011),
   started by hand: GitHub → Actions → **Deploy database** → **Run workflow**, on `main`. Pick the
   target, leave **Dry run** ticked first to see what would be applied, then run again unticked.
   It runs `supabase db push` with the target's connection string from a GitHub secret
   (`DEV_DB_URL` for `murmur-dev`). Today only `dev` exists; `prod` and `PROD_DB_URL` are added
   with `murmur-prod` at Phase 4 ([ADR-022](decisions/ADR-022-prod-project-later.md)). A hosted
   database is never migrated from a laptop.
3. **Edge Functions**: the same workflow deploys changed functions to `murmur-prod`.
4. **Web app**: Vercel deploys `main` to production automatically.
5. Watch the watchdog channel and `/api/health` for 30 minutes.
6. Contract migrations ship in a later release, after the code that needed the old shape is gone.

Commands: [development.md](development.md#commands) (T-004, T-011).

## SLOs and error-budget policy

SLIs and targets: [prd.md](prd.md#reliability-promises-r1r9). Measured monthly from `job_runs`,
`outbox`, `scores` and the health probe, starting in Phase 4. Each R says there whether it holds
on the free stack.

**Error-budget policy (applies from Phase 4; Phases 1–3 apply it to the dev environment):**

| Promise | Budget | When breached |
|---|---|---|
| R1 cross-tenant | Zero | **Stop everything.** Revoke affected sessions, fix, add a regression test, write a postmortem, and tell affected workspaces ([security.md](security.md#incident-steps)). |
| R2 data loss | Zero data lost beyond RPO | Stop feature work; restore; fix the cause; re-run the restore drill. |
| R3, R5, R9 | Zero silent failures, zero duplicate or missed alerts, 100% reproducible | Stop feature work until the cause is fixed and a test covers it. |
| R4, R6, R7, R8 | Target per month in prd.md | When the month's budget is spent (for R7: 3.6 h of failed probes), **feature work stops** and only reliability work merges until the SLI is back within target for 7 days. |

Every breach gets a short postmortem in `docs/postmortems/YYYY-MM-DD-<slug>.md` (folder created
at the first one): what happened, impact, detection time, cause, fix, the test that now covers
it.

## Monitoring and alerts

The `watchdog` job (every 5 min) checks symptoms and posts to the **operator Slack channel**
(a dedicated incoming webhook, env var `OPS_SLACK_WEBHOOK_URL`). Alerts are on what users feel,
not on noise. Each alert names its runbook.

| Alert | Condition (PROPOSED) | Promise | Runbook |
|---|---|---|---|
| Freshness breached | Any source's p95 freshness over the last 2 h > 3 h (`freshness_p95()`). Until Phase 3 adds the inbox, measured from published to matched, not to the inbox. **Built (T-025).** | R4 | RB-01 |
| Source down | Breaker not closed for > 30 min. **Built (T-025).** | R6, R3 | RB-01 |
| Dead letters | Any row in `v_dead_letters`: only collect pairs can die today, a handful at most. Revisit "> 20 new in 1 h" when posts and outbox rows can die. **Built (T-025).** | R3 | RB-02 |
| AI failing | > 20% of AI calls in the last hour not `succeeded` | R6 | RB-03 |
| Spend cap | Any Topic or workspace ≥ 80% of its daily cap; org spend ≥ 80% of the Console limit | R8 | RB-04 |
| Alert backlog | Act now outbox rows not sent within 15 min of `scored_at` | R5 | RB-06 |
| Health probe failing | `/api/health` non-200 twice in a row | R7 | RB-07 |
| Job silent | A scheduled job has no successful run for longer than its limit: `collect` 45 min, `process` 15 min, `engagement` 3 h 15 min, `retention` 26 h (`silent_jobs()`). **Built (T-013).** | R3 | RB-09 |
| Watchdog silent | No `watchdog` `job_runs` row for 15 min, checked by the health endpoint, which reports `degraded`. The `Health check` GitHub Actions workflow calls it every 30 min and fails unless it says `ok`; GitHub emails the founder on a failed run. GitHub can start these runs late and turns them off after 60 days without commits | R3 | RB-07 |
| DB size | `pg_database_size` > 70% of the 500 MB Free limit. **Built (T-025).** | R2, R7 | RB-08 |
| Canary stale | The canary Topic has matched no post in 3 h. **Built (T-025).** | R4 | RB-01 |

**Built so far (T-013, T-025):** every row marked Built above. One SQL function,
`ops_problems()`, lists the open problems; the watchdog posts **one** message per problem: the table `ops_alerts` remembers what was sent, and the row goes away once the job
succeeds again (no "fixed" message yet). It sends first and remembers after, so a failure in
between repeats an alert rather than losing it. Without `OPS_SLACK_WEBHOOK_URL` every watchdog
run fails and says so in `job_runs`. The rest come with the stages they watch (Phase 3).

**The canary (T-025, REQ-111):** a system workspace `Canary` (no members, so no user sees it) with
one Topic, `Canary`, collecting HN for "github", which HN mentions every hour. It is created by a
migration so it exists on every database. Its matches are what "Canary stale" and freshness
watch. Phase 3 must keep its posts out of every user alert.

Availability probe (R7): `watchdog` calls `GET /api/health` on production every 5 minutes and
records the result. Single vantage point, from inside Supabase; ASSUMED good enough at 99.5%
single-region. If `pg_net` isn't available (UNVERIFIED), T-014 picks another probe.

## Runbooks

### RB-01 Source down
1. Open the operator source-health view, `/ops/sources`: breaker state, last error, last success,
   failing and dead pairs, requests this hour. Only users in `OPERATOR_USER_IDS` can see it.
2. Check the provider's status or terms ([integrations.md](integrations.md)). 429 or quota → wait;
   the breaker probes on its own. Auth (401 or 403) → check credentials or approval.
3. Parse errors → capture the payload from `raw_payloads`, add it as a fixture, fix the adapter,
   replay (RB-02).
4. If down for over 24 h, disable the source flag (`source.<id>`) so the inbox shows "Paused"
   instead of "Down", and tell users through the sources status.

### RB-02 Dead letters growing
1. Open `/ops/dead-letters` (account menu → Dead letters, operators only), or query
   `v_dead_letters`: group by stage and `last_error`.
2. Fix the cause in code, with a test reproducing the error from the stored payload.
3. Replay from the operator view (not built yet) or
   `npm run replay -- --stage normalise|gate --from <date> --to <date>`. Dev first. The script
   refuses any host but the local stack and murmur-dev unless you add `--allow-production`, and
   prod needs the founder's go-ahead. Each replay writes an `audit_log` row (`replay.ran`) and a
   `job_runs` row (`replay`).
   - `normalise` reads the raw payloads fetched in the range and stores their posts again. Only
     posts that really changed are rewritten; payloads that still can't be read are counted in
     `items_failed`.
   - `gate` puts the posts first seen in the range back in the gate queue, and the next `process`
     run gates them again. Only new matches are added, so this is also how a new Topic gets
     earlier posts (backfill).
   - Dedupe has no replay: running it again would count posts into their stories twice.
   - A dead `topic_sources` pair: **Replay** on `/ops/dead-letters`. It calls
     `replay_topic_source(id, you)`, which resets its tries, writes an `audit_log` row
     (`collect.replayed`, you as actor), and leaves the pair for the next collect run.

### RB-03 AI failing
1. `ai_labels` status counts for the last hour. Claude 429 → lower the batch size or concurrency.
   529 or 5xx → wait; posts are `rules_only` and the 24 h re-score catches up. 400 spend limit →
   RB-04.
2. Invalid output spike after a prompt release → RB-05.
3. Check https://status.claude.com if the error is broad (URL UNVERIFIED).

### RB-04 Spend cap reached
1. `spend_daily` for the Topic or workspace. Was it real volume, a loop or a bug?
2. Bug → set the flag `ai.enabled = false` for that Topic, fix, re-enable. Real volume → leave the
   cap (posts are `rules_only` until 00:00 UTC) and review the cap value in an ADR if it recurs.
3. Never raise a cap to clear an alert without a written reason in `audit_log`.

### RB-05 Bad scoring or prompt release
1. Flip the flag back to the previous `scoring_version` or `prompt_version`. No deploy needed.
2. Replay `score` (or `label`) for the affected window; history is append-only.
3. Add the failing case to the evaluation set.

### RB-06 Alerts not sending
1. Outbox rows by status and `last_error`.
2. Resend 429 or daily cap (100 on Free) → emails wait; check the upgrade trigger below. Slack 429
   → it backs off on its own.
3. Permanent errors → the channel shows Disconnected to the user; nothing to do but confirm the
   user saw it.
4. Never delete outbox rows to "unstick" them. Mark `dead` with a reason, or replay.

### RB-07 Database or Auth down
1. https://status.supabase.com/ . On Free, check whether the project was **paused** for
   inactivity; restore it from the dashboard.
2. If paused while users depend on it, this triggers the Supabase Pro ADR
   ([ADR-008](decisions/ADR-008-supabase-platform.md)).
3. After recovery: jobs resume from their state; check dead letters and the outbox backlog.

### RB-08 Database near size limit
1. Largest tables (`pg_total_relation_size`). `raw_payloads` first.
2. Confirm the retention job ran. Shorten raw payload retention only through `[OPEN] OD-15`.
3. Over 85% → upgrade per the cost table, with an ADR.

### RB-09 Job silent
1. Look at the job's last runs: `select status, error, started_at from job_runs where job = '<job>'
   order by started_at desc limit 5;`. A failed run says why in `error`.
2. No runs at all? Check the schedule calls: `select status, return_message from
   cron.job_run_details order by start_time desc limit 10;`. "Vault needs project_url and
   secret_key" means the Vault secrets are missing. Then check the function is deployed
   (Supabase → Edge Functions) and its logs.
3. A run stuck as `running` was killed mid-run (such as by the CPU limit). The next run starts
   fresh; the stuck row stays until T-025 cleans such rows up.

## Backups and restore drills

[ADR-016](decisions/ADR-016-backups-on-free-tier.md).

| Phase | Backups | RPO / RTO |
|---|---|---|
| 1–3 (Free) | **None automatic** (Supabase Free has no backups). No real user data in prod yet. Before any risky prod migration, take a manual `supabase db dump` to an encrypted file outside the repo. | Not promised (R2 doesn't hold) |
| 4 onward (Pro, if OD-11 accepted) | Supabase daily backups, kept 7 days | RPO ≤ 24 h; RTO ≤ 4 h (PROPOSED, measured by the drill) |
| PITR | `[LATER]`: $100 a month per 7 days of retention. Trigger: a customer needs RPO < 24 h. | |

### Manual dump and restore

Built in T-014 (`scripts/db-dump.sh`, ADR-016). In plain words: it saves the database's data into
one encrypted file outside the repo. It saves data only, from the `public` and `auth` schemas.
The tables come back from our migrations, because Supabase's schema dump leaves out our sign-up
trigger (it sits on the `auth.users` table). The file name says which migration version the
data belongs to (`murmur-<local|remote>-v<version>-<time>.sql.gpg`).

Needs `gpg` (it ships with Git for Windows) and Docker. Pick a passphrase, keep it in your password
manager, and never put it in the repo, a chat or an agent session.

**Dump** (run it yourself, in your own terminal):

```bash
export DUMP_PASSPHRASE='...'               # from your password manager
DB_URL='<Session pooler string>' bash scripts/db-dump.sh ~/murmur-dumps   # a hosted database
bash scripts/db-dump.sh ~/murmur-dumps                                      # or the local stack
```

It refuses a folder inside the repo and stops if the passphrase is missing.

**Restore into the local stack** (also how to check a dump opens):

```bash
npx supabase db reset --version <version from the file name> --no-seed   # tables, empty
gpg --batch --pinentry-mode loopback --passphrase-fd 3 -d <file> 3<<<"$DUMP_PASSPHRASE" \
  | docker exec -i supabase_db_murmur psql -U postgres -v ON_ERROR_STOP=1 --single-transaction
npm run test:db                                                            # TST-010 on the copy
```

It runs in one transaction, so a failed restore changes nothing. Afterwards,
`npx supabase db reset` puts the normal test data back.
Restoring into a hosted project (a new empty project, then `deploy-db` at that version, then the
same `gpg | psql` with its connection string) is first done in DRILL-01.

**Proven (T-014, 2026-12-19):** dumped the local stack, rebuilt the tables empty at that version,
restored. 3 users, the workspaces, a marker flag and the sign-up trigger all came back, and all
99 database tests (TST-010 included) passed on the restored copy.

**Restore drill:** before the beta (Phase 4 exit gate), then every quarter. Restore the latest
backup into a scratch project (or local), run the verification queries (row counts per table vs
production at backup time; R1 tests against the restored copy), and time it.

| Drill | Date | Backup used | Measured RPO | Measured RTO | Result | Notes |
|---|---|---|---|---|---|---|
| DRILL-01 | Not run yet | | | | | Due before the Phase 4 beta |

## Cost caps

R8 caps (values in [prd.md](prd.md#reliability-promises-r1r9)) are enforced in three places:
1. `spend_daily` is checked before every AI call (per Topic and per workspace).
2. Batch size limits per job run (architecture's job table).
3. The Claude Console organisation spend limit, as the last line of defence
   ([integrations.md](integrations.md#claude-api)).

## Free-tier cost table

What is free, its limit, and the **measured** trigger to upgrade. Upgrades need an ADR
([ADR-021](decisions/ADR-021-free-tier-first.md)). Limits CONFIRMED on 2026-12-14
([integrations.md](integrations.md)).

| Service | Free | Limit that matters | Upgrade trigger (measured) | Upgrade | ADR |
|---|---|---|---|---|---|
| Vercel | Hobby | Personal or non-commercial use only; 1M function invocations; 100 GB transfer; paused when over | Before the first external beta workspace (`[OPEN] OD-04`), or any included usage > 70% in a month | Pro, $20/month per seat | [ADR-001](decisions/ADR-001-nextjs-on-vercel-hobby.md) |
| Supabase | Free | Pause after 1 week idle; no backups; 500 MB DB; 2 projects; 500k Edge Function invocations; 150 s functions | Phase 4 entry (users rely on R2 and R4), or DB > 70% (350 MB), or invocations > 70% | Pro, from $25/month | [ADR-008](decisions/ADR-008-supabase-platform.md) |
| Resend | Free | 100 emails a day, 3,000 a month | Max daily sends over 7 days > 70, or monthly > 2,100 | Paid plan (price UNVERIFIED) | [ADR-014](decisions/ADR-014-email-and-slack.md) |
| Slack webhooks | Free | 1 message a second per channel | n/a | n/a | [ADR-014](decisions/ADR-014-email-and-slack.md) |
| GitHub Actions | $12 of compute a month (private repo) | About 2,000 Linux minutes (estimated) | Monthly use > 70% | Pay for usage, or trim CI | [ADR-021](decisions/ADR-021-free-tier-first.md) |
| YouTube Data API | Default quota | 100 searches a day | Planned searches > 70 a day | Quota audit (free, needs compliance) | [ADR-011](decisions/ADR-011-source-adapter-interface.md) |
| HN, RSS, Bluesky | Free | Rate limits UNVERIFIED | Breaker opens on 429 more than once a day | Lower frequency | [ADR-011](decisions/ADR-011-source-adapter-interface.md) |
| Claude API | Pay per use | Capped by R8 | n/a (always paid) | n/a | [ADR-009](decisions/ADR-009-claude-api.md) |
| Claude Pro | $20/month | Build tool | n/a | n/a | [ADR-017](decisions/ADR-017-claude-code-on-pro.md) |

Edge Function invocations, estimated from the job table in [architecture.md](architecture.md#jobs-and-schedules-proposed):
about 92,000 a month, mostly `send` (1 a minute). That is under the 500,000 Free allowance.

## Cost model (estimated)

Rebuilt from verified unit prices ([integrations.md](integrations.md#claude-api)). Replaces the
pitch's $870, $880 and $550 figures, which disagree (`[OPEN] OD-02`). **Every volume is ASSUMED;
nothing is measured.**

Assumptions: 2 Topics per user (pitch); 30% of collected posts pass the gate (pitch); 3% of
collected posts are Act now (pitch); label call 600 input + 60 output tokens, Haiku 5.5 via Batch
(50% off); explanation 1,000 input + 150 output tokens, Sonnet 5.5 synchronous; weekly insights
20,000 input + 1,500 output tokens, Sonnet 5.5 via Batch. No prompt caching assumed.

| Per Topic per month | 100 posts collected a day | 300 posts collected a day |
|---|---|---|
| Labels (Haiku, Batch): $0.000045 each | 900 → $0.04 | 2,700 → $0.12 |
| Explanations (Sonnet): $0.0035 each | 90 → $0.32 | 270 → $0.95 |
| Weekly insights (Sonnet, Batch): $0.0275 each | → $0.12 | → $0.12 |
| **AI per Topic** | **≈ $0.48** | **≈ $1.19** |
| **AI per user (2 Topics)** | **≈ $0.95** | **≈ $2.37** |

Reading: Sonnet explanations dominate. **H-004 (< $1 per user per month) holds only if Act now
stays at about 3 posts or fewer per Topic per day.** Levers: fewer Act now posts (which the
product wants anyway), prompt caching on the shared system prompt (cache reads are 0.05× on
Sonnet 5.5), or Batch explanations if `[OPEN] OD-10` allows.

| Fixed, per month (estimated) | Phases 1–3 | Phase 4 beta (5–10 teams) |
|---|---|---|
| Claude Pro (build) | $20 | $20 |
| Supabase | $0 | $25 (Pro, if OD-11) |
| Vercel | $0 | $20 (Pro, if OD-04) |
| Resend, Slack, GitHub, sources | $0 | $0 |
| Claude API | < $5 (dev volumes, estimated) | ≈ $15–36 (about 30 Topics) |
| **Total** | **≈ $20–25** | **≈ $80–100** |

At 1,000 users, AI alone is about $950–2,370 a month (estimated); Supabase compute and Resend
paid prices are UNVERIFIED, so no total is given.
