# Handoff

The state of the project for the next session. **Update this at the end of every substantial
session** (AGENTS.md rule 12).

## Current state (2026-12-18)

- **Phase:** Phase 1 in progress. T-001 to T-008 and T-011 are merged (PRs #1 to #9; PR #9 merged
  by the agent overnight, as the founder allowed), and T-010 (PR #10, merged overnight too).
  T-012 (PR #11, merged overnight). **T-014 is done** on branch `t-014-db-dump`.
- **T-009 is done** (PR #14 merged, migration deployed to `murmur-dev`). The founder's
  click-through on the live site passed on 2026-12-19: Google sign-in, invite, accept by email
  link, switch workspace, remove (access gone on both sides).
  - Sign in with an email link or Google (ADR-024, closes OD-14). Signed-out visitors go to
    `/sign-in`. The top-bar menu switches workspace and signs out.
  - `/settings/members`: everyone in the workspace; owners invite (makes a link to copy and send),
    change roles and remove; anyone can leave. `/invite/<token>` joins after sign-in.
  - Tested locally: signing in through the real email link lands on the members page; a used
    link is refused; `b@test` sees only Workspace B. Not tested by machine: the buttons (invite,
    accept, switch, remove), which need the founder's click-through.
  - Hosted setup is done: [development.md#sign-in-setup](development.md#sign-in-setup). Email
    templates are skipped (free plan needs a domain for them), so a hosted email link must be
    opened in the same browser that asked for it. Google is in Testing mode: add each Google
    email under Test users.
- **T-014 in plain words:** a manual backup you can take before a risky database change.
  - `scripts/db-dump.sh` saves the data into one encrypted file outside the repo (passphrase
    from your password manager). The tables come back from our migrations, because Supabase's
    schema dump drops our sign-up trigger. Found during the drill, so the script saves data only.
  - Proven: dump, empty the database, restore, and all 99 database tests pass on the copy.
  - How to: [operations.md](operations.md#manual-dump-and-restore).
  - **For the founder:** ADR-016 is still "Proposed". Accept it if you agree: no automatic
    backups until Phase 4, a manual dump before risky changes.
- **T-012 in plain words:** switches you can flip without a deploy.
  - `feature_flags` table: one row per flag, for everyone or for one workspace (which wins).
  - `core/flags.ts` reads them and keeps them 30 seconds; a job sees a flip on its next run
    (TST-194, tested against the real local table).
  - Flipping is SQL for now ([releases.md](releases.md#feature-flags)); each change writes an
    audit row.
- **T-010 in plain words:** jobs and people's actions now leave a record.
  - `core/log.ts`: one JSON line per event. Only fixed fields can be logged (job, run id, item,
    stage, time, error), and emails or long tokens in the message are masked.
  - `core/pipeline/run.ts`: every job runs through `runJob`, which writes a `job_runs` row when it
    starts and when it ends. A failed job leaves a `failed` row saying why, then the error is
    raised again, so nothing fails silently. Tested against the real local table.
  - `audit_log`: inviting, joining, role changes, removing and leaving each write one row, with
    who did it. Owners can read their workspace's log; nobody can edit or delete it.
- **Permission rule changed (founder, 2026-12-19):** plain `npx supabase db reset` (local) no
  longer asks; with `--remote`, `--linked` or `--db-url` it is blocked (`.claude/settings.json`).
- **T-011 in plain words:** a safe way to put database changes on `murmur-dev`.
  - CI now proves every migration applies to an empty database, and that a branch's new
    migrations apply on top of `main`'s database holding `main`'s test data
    (`scripts/test-new-migrations.sh`). That's the situation a real deploy meets.
  - **Deploy database** is a GitHub Actions workflow you start by hand, from `main` only. It's a
    dry run by default, so you see what it would do first. It applies migrations with
    `supabase db push`, using the connection string in the GitHub secret `DEV_DB_URL`.
  - **First deploy done (2026-12-19):** the founder added `DEV_DB_URL`; Deploy database ran as a
    dry run (listed 3 migrations), then for real ("Applying migration ..." x3, "Finished"). The
    read-only connector shows all 6 tables on `murmur-dev` with RLS on, the 3 migrations in its
    history, and the sign-up trigger in place.
- **T-008 in plain words:** a test now proves that nobody can reach another workspace's data.
  - Signed in as `a@test`, and signed out, it tries to read, add, change and delete Workspace B's
    rows in every table: all blocked (`supabase/tests/rls.test.sql`, 34 checks).
  - If someone adds a table and forgets to test it, or forgets to switch on RLS, the suite fails.
  - Proven: loosening one access rule made it fail and name the leak.
  - How to add a table to it: [testing.md](testing.md#rls-tests).
- **Founder decision (2026-12-18):** T-011 (deploy database changes to `murmur-dev`) comes before
  T-009 (sign-in screens), so T-009's preview has the tables it needs.
- **T-007 in plain words:** the database now knows about workspaces and who belongs to them.
  - Three tables: `workspaces`, `workspace_members` (owner or member) and `workspace_invites`.
  - Signing up creates "My workspace" with you as owner, automatically, inside the database
    ([ADR-023](decisions/ADR-023-signup-trigger.md)).
  - Owners invite by email (max 20 a day). The invite link works once, for that email only, for
    7 days. Owners remove members and change roles; members can leave. A workspace can never
    lose its last owner.
  - People see only their own workspaces. Signed-out visitors see nothing.
  - Test data: `a@test` owns Workspace A, `b@test` owns B, `c@test` is a member of A
    ([development.md](development.md#local-sandbox)).
  - 31 database tests prove all of the above (`npm run test:db`, part of `verify`). So
    `verify` now needs the local stack running (`npx supabase start`), and CI starts it too.
  - **Not on `murmur-dev` yet.** These tables exist only locally. Applying migrations to
    `murmur-dev` comes with the deploy workflow (T-011); nothing on the preview uses them before
    the sign-in screens (T-009).
- **T-006 in plain words:** the app has a light and a dark theme.
  - It follows the device by default. On `/settings/appearance` you can pick System, Light or
    Dark; the choice is saved in this browser (cookie `murmur-theme`) and survives a reload.
  - A tiny script in `<head>` applies the theme before the page is drawn, so there's no flash.
    The server never reads the cookie, so the pages stay static (fast).
  - Tested: 4 unit tests run the real script; screenshots in Edge show light and dark at 1280
    and about 490 px wide (Edge's headless mode can't go narrower). The founder checked the
    preview and confirmed dark mode works.
  - There's no link to the settings page yet. Navigation comes with the Phase 2 screens.
- **T-005 in plain words:**
  - Supabase `murmur-dev` (Free, project ID `qqnceukkrfngmmypmafz`) exists. Vercel (Hobby) builds
    a preview for every PR; only **Preview** has the two Supabase settings. Previews sit behind
    Vercel's sign-in, so an agent can't open them: the founder checks them in a signed-in browser.
  - The preview's `/api/health` shows `ok` for `murmur-dev` (the founder checked it on 2026-12-18).
  - `pg_cron`, `pg_net` and `pg_trgm` are available on `murmur-dev`, with the same versions as
    locally, and none is switched on.
  - **Supabase connector for agents:** Claude Code has Supabase's MCP server set up for
    `murmur-dev` only and **read-only** (`project_ref` and `read_only=true` in its address; local
    config, private to the founder). Agents can run queries there without any key in the session.
    It can't reach `murmur-prod`. Write access is a deliberate switch, first needed in T-011.
  - `GET /api/health` tells you which Supabase project a deployment uses and whether it answers
    (`{"status":"ok","project":"<ref>"}`; `local` for the Docker stack). Tested locally: `ok` 200,
    `down` 503 with the sign-in service stopped, `misconfigured` 503 with no settings. It calls
    Supabase's `/auth/v1/health`. It first called `/rest/v1/`, but hosted Supabase refuses that
    with a public key (401 "Secret API key required", seen on `murmur-dev`), while the local stack
    allows it. Lesson: local Supabase is not always the same as hosted, so check new calls on `murmur-dev` too.
  - `main` is protected: GitHub won't merge anything until the `verify` check is green, admins
    included. OD-16 is closed: the repo is public, so GitHub Free allows this.
  - Only `murmur-dev` gets created now. `murmur-prod` waits for Phase 4 (founder,
    [ADR-022](decisions/ADR-022-prod-project-later.md)), so production shows `misconfigured` until then.
- **Code:** Next.js 16.5.1 App Router app (TypeScript strict, Tailwind v4, Node 26 in `.nvmrc`); Quartz
  theme, lint and 25 components installed untouched; root layout wired; `AppShell` (top bar, no
  sidebar), `meaning.ts`, the theme script and `ThemeSwitch` in `components/murmur/`; pages: `/`
  (an empty Inbox), `/settings/appearance` and `/api/health`. `npm run verify`
  (type check, Quartz lint, project lint, Vitest) and CI (`verify`, `npm audit`, gitleaks). One
  unit test: each intent has its own hue (D3). Claude Code guardrails: `.claude/settings.json`
  (allow/ask/deny) and a PostToolUse hook that Quartz-lints each edited file. No schema, migrations
  or auth yet.
- **T-004 in plain words:** you can now run a full copy of the database on this computer, and
  nothing touches the real one.
  - Docker Desktop (4.103.0) runs the local Supabase stack. Start it with `npx supabase start` and
    stop it with `npx supabase stop`. The first start downloads the images and takes more than
    10 minutes.
  - `npx supabase db reset` wipes the local database and rebuilds it. There are no tables yet.
  - `npm run gen:types` reads the local database and writes `core/database.types.ts`, so the code
    knows the table shapes. Run it again after every schema change and commit the file.
  - Three Postgres add-ons we plan to use, `pg_cron` (timed jobs), `pg_net` (web calls from the
    database) and `pg_trgm` (fuzzy text search), are available locally but not switched on
    ([integrations.md](integrations.md#supabase)).
  - `.env.example` lists the names of the settings the app needs, never their values. `npm run
    check:bundle` makes sure no secret setting leaks into code sent to the browser.
  - There is no test data (`supabase/seed.sql`) yet. The founder moved it to T-007, the first
    task with tables to fill.
- **Docs:** this `docs/` set, `AGENTS.md`, `CLAUDE.md` (imports AGENTS.md), and 23 ADRs plus a template (D1–D6
  accepted, ADR-007 and ADR-021 to ADR-023 accepted, the rest proposed).
- **Quartz:** installed from the design.how registry on 2026-12-14. `SKILL.md` is byte-identical to
  the copy read at `1ce5304466db2ba47a7a7524603e86df77c702bd`; the registry serves no SHA, so the
  exact source commit of the other files is UNVERIFIED ([design-system.md](design-system.md)).
- **Repo:** `pxlshelf/murmur` (it used to be `madebyosama/murmur`; the founder confirmed the move on
  2026-12-18). It is **public** and owned by a personal account (checked 2026-12-18), so gitleaks
  needs no licence and branch protection is free. If it ever goes private, check both again.
- **GitHub CLI:** `gh` 2.108.0 is installed and signed in as `pxlshelf` (2026-12-18), so an agent
  can open pull requests with `gh pr create`. A terminal opened before the install may not find
  `gh`; use `"C:\Program Files\GitHub CLI\gh.exe"` there.
- **Carried forward:** `murmur-dev` has no tables yet; T-011 puts them there. The Supabase
  connector is read-only, so it can't.
- **Measured numbers:** none.

## Next task

**T-019 is done** (PR #23 merged): the `collect` job. pg_cron calls it every 15 minutes; it takes a
job lock, leases due Topic × source pairs, searches HN and RSS, stores raw payloads and backs off
failed pairs until they are dead letters. Locally, cron ran it and HN, the Supabase blog and
Google News were collected. [ADR-025](decisions/ADR-025-job-lock-and-cron-auth.md) (job lock as a
row; cron auth) was accepted by the founder on 2026-12-20.

**Founder steps after merge** (one at a time, development.md "Scheduled jobs"): add the
`SUPABASE_ACCESS_TOKEN` GitHub secret; run **Deploy database** (dry run, then real; it now also
deploys Edge Functions); add the two Vault secrets in murmur-dev's SQL editor. The first deploy
also checks that the function bundles `core/` (ADR-010).

**T-020 is done** (normalise inside `collect`,
[ADR-026](decisions/ADR-026-normalise-in-collect.md)): each response is stored and turned into
posts in one transaction (`store_fetch`). **T-021 is done:** the `process` job (every 5 minutes)
dedupes posts into stories with `dedupe_posts`. Locally, collect stored 977 posts and process gave
500 of them stories in one run. **T-022 is done:** `process` then gates the deduped posts into
Topics (`topic_posts`). Locally, 663 posts gave 418 topic posts. **T-023 is done:** `npm run replay -- --stage
normalise|gate --from … --to …` (see RB-02 in operations.md). **T-024 is done:** breaker and
rate budget in collect ([ADR-027](decisions/ADR-027-breaker-per-upstream.md)), a Sources page
(account menu → Sources), `/ops/sources` for operators, and the degraded alert under the top bar.
**T-013 is done:** see below. **T-026
is done:** `/ops/dead-letters` with **Replay** (account menu → Dead letters, operators only). **T-027 is done:** raw payloads are deleted after 30 days (OD-15 decided). The size alert waits for the Slack
webhook (T-025).

**T-013 is done:** the `watchdog` job (every 5 minutes) posts one Slack message per job with no
successful run for too long (`collect` 45 min, `process` 15 min, `retention` 26 h), and forgets
it once the job succeeds. `GET /api/health` now does a database round trip and says `degraded`
when the watchdog hasn't finished ok in 15 minutes. The founder saved `OPS_SLACK_WEBHOOK_URL` as
an Edge Function secret on murmur-dev (2026-12-21). Checked locally with a fake Slack listener:
three silent jobs gave three messages, the second run gave none.

**Differs from the T-013 acceptance line:** if the watchdog schedule stops, health says
`degraded`, but no Slack message is posted: the watchdog is the thing that posts, and nothing
watches it from outside yet. **Decided by the founder (2026-12-21):** close it with a scheduled
GitHub Actions workflow that calls `/api/health` every 30 minutes and fails unless it says `ok`;
GitHub emails the founder on a failed run. No new account or secret. Build it **right after the
T-019 deploy on murmur-dev**, since before that health is always `degraded`. Known limits: GitHub
can start scheduled runs late, and turns them off after 60 days without commits. A faster
uptime service waits for Phase 5, when R7 becomes a promise.

**First deploy of the jobs (2026-12-22):** the founder ran Deploy database (8 migrations, 3
functions) and added the Vault secrets. Every job then failed with 403 on its first write:
hosted murmur-dev doesn't grant `service_role` the tables, the local stack does. Fixed by
`20261222090000_service_role_grants.sql`.

**Second deploy (2026-12-23):** the founder rotated the Slack webhook (old URL removed in
Slack, new one saved as `OPS_SLACK_WEBHOOK_URL` on murmur-dev), then ran Deploy database to
ship the grants and the webhook fix (PR #35). Checked in `job_runs`: `collect`, `process` and
`watchdog` all finish `ok`, watchdog every 5 minutes on the new code. Not checked yet: a real
message reaching Slack, because no job has gone silent.

**Still needed from the founder:** `SUPABASE_SECRET_KEY` and `OPERATOR_USER_IDS` in Vercel for
the operator pages.

**Founder, for `/ops/sources` on a deploy:** in Vercel, set `SUPABASE_SECRET_KEY` (the dev
project's secret key, Preview only) and `OPERATOR_USER_IDS` (your user id, from Supabase →
Authentication → Users). Without them the page shows an error; nobody else can see it either way.

**Differs from the T-024 acceptance line:** forcing HN to fail shows HN in the alert within one
cycle, but as "Retrying" (warn). It shows as "Down" after 5 failures in a row, as architecture.md's
breaker table says. Change `FAILURES_TO_OPEN` if you want Down sooner. Full row in
[roadmap.md](roadmap.md#phase-2-tasks).

**OD-19 decided:** Google News RSS is on while Murmur is in personal use (flag
`source.google_news_rss`, set by migration `20261219182042_google_news_flag.sql`). Turn it off or
remove it before the first beta workspace: that is now a Phase 4 dependency.

T-028
(Sign in with Claude) is **paused**: branch `t-028-claude-sign-in`, PR #16 closed.

**Known flaky (local only):** twice, `verify` failed 2 unit tests, and twice the local database
dropped a connection ("Connection terminated unexpectedly") right after a reset. Reruns passed;
it was never captured. Pinned down on 2026-12-20: `scripts/test-new-migrations.sh` failed twice
at `migration up` with "Connection terminated unexpectedly" right after its `db reset`, and
passed on the third try. If `verify` fails, rerun it and save the output
(`npm run verify > verify.log 2>&1`), then look for "Failed Tests" in it.

**Health check is done:** `.github/workflows/health-check.yml` calls
`https://murmur.pxlshelf.com/api/health` every 30 minutes and fails unless it says `ok`;
GitHub emails the founder on a failed run. This closes the T-013 gap above. It can also be run by
hand (Actions → Health check → Run workflow).

**T-025 is done:** migration `*_canary_and_symptoms.sql` adds
- the **canary**: workspace `Canary` (system, no members) with one Topic collecting HN for
  "github". A migration, not seed.sql, so it reaches murmur-dev;
- `freshness_p95(from, to)`: the freshness SLI per source (TST-040, fixed-clock pgTAP test);
- `ops_problems()`: every open operator problem in one place. The watchdog now posts each new one
  once and clears it when fixed: job silent, source down (breaker not closed for 30 min), any dead
  letter, freshness p95 over 3 h in the last 2 h, canary with no match in 3 h, database over
  350 MB (70% of 500 MB).

**Decided by the founder (2026-12-24), differs from the T-025 row and prompt:**
- Freshness is measured from published to **matched**, because the inbox (`inbox_at`) arrives in
  Phase 3. Switch then (marked `shortcut:` in the migration).
- No "stuck `running` job" check: a stuck run holds the job lock, so the next runs skip and
  "job silent" fires anyway.
- Dead letters alert on **any** dead letter, not "> 20 in 1 h": only collect pairs can die today.

Also fixed: `retention.test.sql` failed on a local stack whose daily retention job had really
run; it now clears earlier retention runs inside its transaction.

**T-025 is on murmur-dev (2026-12-24):** Deploy database run #15 (dry run first: only this
migration). The 16:00 UTC collect fetched 301 HN posts for the canary; the 16:05 process matched
142. The one match newer than the Topic arrived 9 min after publishing. Watchdog runs ok, no open
problems. To check the canary any time: `select count(*), max(matched_at) from topic_posts tp join
workspaces w on w.id = tp.workspace_id where w.is_system;`. Not seen yet: a real alert in Slack.

**T-029 is done (Topics page), started early by the founder (2026-12-24):** `/topics` lists,
creates and deletes Topics; every Topic collects from Hacker News. A migration
(`*_topic_name_unique.sql`) allows one live Topic per name in a workspace: during testing, a
repeated submit saved the same Topic twice. Checked in Chrome on the local stack as `a@test`:
create, a keyword equal to an exclude refused, a repeated name refused, delete with confirm.
Seen at 516 px (Chrome's narrowest window here) and 1280 px, not 390. Not built: edit, guided
setup, sources and RSS feeds (RSS needs the resolved-address check first). Found, not fixed:
the dev overlay reports `Date.now()` during prerender in `AppShell`'s `Account`, on every page.
**Deployed (2026-12-25):** Deploy database run #17 on murmur-dev (dry run #16 listed only the
unique-name migration); the index `topics_workspace_name` is there. Topics can be created on dev.

**T-030 is done (plain inbox):** the home page lists the workspace's newest 100 matched posts,
newest first: post (title, or the first 300 characters of a comment, plain text, linked only if
the address is http or https), Topic, source and published time in UTC. Deleted Topics' posts are
left out. Checked in Chrome on the local stack as `a@test` with test rows: order, a deleted
Topic's post hidden, `<script>` text shown as text, a `javascript:` link not linked; at 516 px
the table scrolls inside its frame. Not built: paging, filters, the detail sheet, scores.

**T-031 is done (rules scoring, the calculation), started early by the founder (2026-12-25):**
`core/domain/score.ts` scores a post 0–100 by the prd.md spec, with 6 unit tests (both worked
examples, bucket boundaries, rules-only intent and sentiment, relevance, Client hunting freshness).
Nothing calls it yet. Intent phrases for rules only: the spec's four examples for every kind
(OD-21). `intents` and `buckets` moved from the meaning map to `score.ts`.

**T-032 is done (scores in the inbox):** a migration adds `scores` (append-only, members read
their own) and the inbox columns on `topic_posts`; `process` now scores each new match rules
only as its last step (`score_inputs` → `core/domain/score.ts` → `save_scores`). Reach and Speed
come from the source's last 14 days once it has 200 posts with engagement (murmur-dev's HN had
269 on 2026-12-25). The inbox shows Act now, then Review, by score; FYI stays out. Tests: pgTAP
`score.test.sql` (10, exact percentiles), `process.db.test.ts` (the real job twice: one score),
4 unit tests for the step; RLS suite covers `scores`. Checked in Chrome locally: 78 Act now, 58
Review, a comment-only match 43 FYI hidden, long comments wrap. Not built: re-score in the first
24 h (needs the engagement job), the "Not explained" mark, explain. Matches made before the deploy
are still queued, so the first runs score them (500 a run).
**Deploy (2026-12-25):** run #19 applied the scores migration, then failed deploying the Edge
Functions: `core/domain/score.ts` imported `./gate` without `.ts`, which Deno can't load. The
old `process` kept running (it works with the new tables but doesn't score). Fixed in the next PR,
with a lint rule for it (PR #44). Run #20 deployed it; the next `process` runs scored 274 topic
posts (Canary: 15 Review, 249 FYI; the founder's Postgres Topic: 10 FYI, best 48: low HN
engagement when first seen).

**T-033 is done (re-scoring and the FYI list):** the hourly `engagement` job (20 past the hour)
refreshes engagement for young matched HN posts and queues their re-scores; `save_scores` now skips
a re-score whose total is unchanged; the watchdog expects `engagement` within 3 h 15 min. The
inbox lists FYI below Act now and Review (founder's choice while scores are rules only). Tests:
`engagement.test.ts` (3), pgTAP `rescore.test.sql` (9); both Edge Functions boot locally in Deno.
Watch: `scores` grows by one row per changed total; check its size in the exit-gate evidence.
Also: `verify` now runs the `*.db.test.ts` files one at a time (they share the local queue; in
parallel, the real `process` run in one took another's rows).
Deploy database #22 applied it on murmur-dev (2026-12-25).

**T-034 is done (post detail):** each inbox row opens `/posts/[id]` with the score, bucket, Topic,
post text, a link to the original and "Why this score": one sentence and the points per signal
(`explain()` beside the rules in `core/domain/score.ts`, tested). No AI, no new tables, no deploy
of the database needed (Vercel deploys the page).

**T-035 is done (feedback buttons):** Useful / Not useful on the post page. Migration
`20261225170000_feedback.sql`: `feedback` (RLS: members read their workspace's votes, write only
their own, on a topic post of that workspace) and `set_feedback()`. Tests: pgTAP `feedback.test.sql`
(7), RLS suite +9. Not done: vote history in `events` (REQ-043 asks for it; the table doesn't exist
yet) and the confirmation note (needs weight learning, Phase 4).
Deploy database #24 applied it on murmur-dev (2026-12-25).

**T-036 is done (edit a Topic):** Topics row menu → Edit. A trigger on `topics` (kind or terms
changed) sends the Topic's matches back to `matched`; `process` re-runs the gate while scoring
and calls `unmatch_topic_posts` for those that no longer fit (stage `unmatched`, out of the inbox,
post page 404). Editing back brings them back. Old posts aren't searched for new keywords. Tests:
pgTAP `topic_edit.test.sql` (6), `score.test.ts` updated. Deploy database #26 applied it on murmur-dev
(2026-12-25).

**T-038 is done (RSS feeds per Topic, REQ-013):** the Topic form has "Collect from Hacker News" and
"RSS feeds". `parseTopic` checks the URLs (http(s), at most 10, at least one source); the action
fetches each new feed once through the real adapter (`lib/server/feed-check.ts`) and says why one
fails. The RSS adapter now takes a required `guard`: `publicOnly(resolve)` refuses a host that is,
or resolves to, a private address, on every hop of a redirect (followed by hand, at most 3).
`collect` passes a `Deno.resolveDns` lookup (tried in the local Edge runtime). Members may change
only `config` and `enabled` on `topic_sources` (grant), so editing adds new rows and switches the
rest on or off. **No migration**; Deploy database is still needed, to deploy the changed `collect`
function. `[OPEN]` 10 feeds per Topic is my default (keeps a run inside the RSS budget); say if
you want another number.

**Next: the Phase 2 exit gate.** Phase 2's tasks are all done (T-028 paused). The gate needs 7
days on murmur-dev with the canary fresh, then the evidence, then the Phase 3 task list.

Exact prompt to start it (7 days after the deploy):

```text
Read AGENTS.md, docs/README.md and docs/handoff.md, then the Phase 2 exit gate in
docs/roadmap.md and the Phase 2 row in docs/testing.md "Quality gates per phase". On murmur-dev,
gather the evidence: 7 days of the canary fresh (ops_alerts and job_runs), freshness_p95 per
source over 7 days, dead letters, DB size growth per day and the 500 MB runway. Write it up in
plain words in docs/handoff.md, say which gate items pass or fail, and if all pass, draft the
Phase 3 task list in docs/roadmap.md for the founder to approve. One PR.
```

## Verification commands

`npm run verify` runs the type check, Quartz lint, project lint and unit tests, stopping at the
first failure. CI also runs `npm audit --audit-level=high` and gitleaks. By hand, also check:

| Check | Command |
|---|---|
| Build | `npm run build` |
| No Quartz files edited | `git diff --stat main -- components/quartz lib/quartz quartz.eslint.config.mjs .claude/skills/quartz` is empty |
| No secrets staged | `git diff --cached --name-only` contains no `.env` file other than `.env.example` |

## Open decisions

The founder decides each. Every `[OPEN]` in the docs points to one of these.

| ID | Decision | Recommendation | Why | Alternatives |
|---|---|---|---|---|
| OD-01 | Timeline: 8 weeks vs 16 weeks vs ~40 days | **Gated phases, no dates** ([roadmap.md](roadmap.md)) | No estimate is evidence-based; Claude Pro limits are unpublished; approvals are outside our control | Pick a date and cut scope to fit it |
| OD-02 | Running cost: $870 vs $880 vs $550 at 1,000 users | **Use the rebuilt, estimated model** in [operations.md](operations.md#cost-model-estimated) (AI ≈ $0.95–2.37 per user) and measure in the beta | The pitch figures disagree and weren't built from current prices | Keep a pitch figure as a placeholder |
| OD-03 | Table count: 6, 7 or 10 | **Accept the derived 26 (Phases 1–4) + 3 (Phase 7)** ([data-model.md](data-model.md)) | Each table has a stated reason tied to a requirement or R1–R9 | Merge tables (fewer, wider) at the cost of clarity |
| OD-04 | When to move from Vercel Hobby to Pro ($20/month) | **Before the first external beta workspace (Phase 4 entry)** | Vercel's terms limit Hobby to "personal or non-commercial use"; a beta for businesses is arguably commercial even if free | At the first paying customer or public launch (cheaper, more terms risk) |
| OD-05 | Customer pricing | **Decide after the Phase 0 interviews** (H-007) | No gross-margin metric is possible without it, but a guess now isn't evidence | Set a placeholder price now and test it in interviews |
| OD-06 | Billing provider | **Decide in Phase 5** with the pricing model | Depends on pricing, tax handling and markets | A merchant of record vs a payment processor (compare in an ADR then) |
| OD-07 | Who labels the evaluation set | **The founder, plus a second labeller on a 50-post overlap** | Agreement score shows whether labels are reliable | Paid annotators; beta users |
| OD-08 | Retention of author handles | **Keep with the post (90 days; YouTube 30), never copy into aggregates** | Needed for context and dedupe; minimised by expiry | Hash handles; drop them entirely |
| OD-09 | Support channel (and privacy contact) | **One email address on the Murmur domain**, answered by the founder; stated hours | Free, simple, works for beta | Shared Slack channel per beta team; a help desk tool (paid) |
| OD-10 | Batch vs synchronous AI | **Batch for labels and insights; synchronous only for Act now explanations** | Batch is 50% cheaper; only explanations are latency-sensitive; alerts don't wait for AI | All synchronous (faster, about 2× label cost); explanations by Batch (cheaper, slower why lines) |
| OD-11 | Supabase Pro at Phase 4 entry, and the R2 target (RPO ≤ 24 h) | **Yes: Pro ($25/month) at Phase 4 entry; RPO 24 h with daily backups; no PITR** | Free has no backups and pauses after a week idle; beta users need R2 and R4 | Stay Free with manual dumps (R2 not met); add PITR ($100/month) |
| OD-12 | How layer 2 overrides Quartz tokens | **Override existing channel/role tokens under Quartz's own light and dark selectors in `styles/murmur-theme.css`; keep it empty until needed** | Quartz documents no theming method, though the installed `tokens.css` calls itself "the one file to retune" (found in T-001), which clashes with never editing Quartz files; this changes one file and survives updates | Wait for Quartz to document "Customize" |
| OD-13 | "Asking for help" as a sixth intent label | **Add `question` as a sixth label with no kind hue (plain badge word)** after the evaluation set shows it matters | D3 fixes five hued labels; a plain word doesn't break that | Fold into `buying`/`none` (current default) |
| OD-14 | Sign-in method | **Closed (2026-12-19, ADR-024): email link + Google now; Sign in with Claude next (T-028); password and ChatGPT later** | Founder chose; ChatGPT is partner-only, password needs a domain | |
| OD-15 | Raw payload retention | **Decided (founder, 2026-12-20): 30 days. Changed (founder, 2026-12-27): 7 days**, after measuring ~19 MB a day (full by about 2027-01-20). Built in T-027, changed in T-042 (`run_retention()`) | Replay window for fixes while protecting the 500 MB Free DB | 7 days (smaller); 90 days (longer replay, more storage) |
| OD-16 | Branch protection on a private Free GitHub repo | **Closed (T-005, 2026-12-18): doesn't apply.** The repo is public; protection on `main` is on | Public repos get it on Free | Reopen only if the repo goes private |
| OD-17 | Who may delete a Topic | **Any member** (owners can restore from audit) | Small teams; Topics are shared work | Owners only |
| OD-18 | Where Quartz's Sidebar comes from | **Not in the registry (checked in T-001). Keep the layer-3 `AppShell` stand-in without a sidebar; add navigation in layer 3 when Phase 2 screens need it, and report the gap upstream** | `SKILL.md`'s page shell names Sidebar, but its component list doesn't | Use shadcn's own sidebar themed by Quartz tokens (risk: not Quartz-reviewed) |
| OD-19 | Use Google News RSS at all | **Decided (founder, 2026-12-19): yes while Murmur is in personal use, remove later.** Flag `source.google_news_rss` is on by migration `20261219182042_google_news_flag.sql` | Every Google News feed says it is "solely" for "a personal feed reader for personal, non-commercial use", so it must go off before the first beta workspace (a Phase 4 dependency) | Publisher RSS feeds only |
| OD-20 | Toolchain details: schema library, test runners, exact Supabase CLI commands | **Decide in T-001 to T-004** (Vitest decided in T-002; ASSUMED zod, Playwright) and record in development.md | Small, reversible choices best made with the code | Decide now without the code |
| OD-21 | The rules-only intent phrases for each Topic kind | **Use the spec's four examples for every kind** ("looking for", "recommend", "hiring", "switching from"; `core/domain/score.ts`) until the evaluation set shows per-kind lists help | prd.md gives only examples ("such as") | A list per kind now (a guess) |

## Blockers and unverified facts

No blockers. These need checking before the task named:

| Fact (UNVERIFIED) | Before |
|---|---|
| That `db reset` loads a seed file (none exists yet) | T-007 |
| Free log retention; what keeps a Free project awake | Phase 2 |
| HN Algolia rate limit and 429/5xx shapes (no rate-limit headers seen; search and fields CONFIRMED in T-017) | T-019 (watch real runs) |
| Bluesky rate limits without an account (none published; budget guessed at 300 an hour); whether Supabase's servers are refused (checked only from a home connection) | T-044 (watch real runs) |
| Reddit terms; YouTube error shapes | Phase 4 planning |
| How well Haiku 5.5 labels our posts (no evaluation set yet, TST-120); real Batch latency and cost per Topic per day (only a local fake was used) | T-045 (watch real runs after the key is set) |
| Threads: the real response shape and paging (fixtures follow Meta's example, not a recording); the over-limit error; whether the Bearer header works; whether Meta approves a listening product (Platform Terms forbid surveillance tools) | T-046 (first run with a token) |
| AI labels are off by the founder's choice (2026-12-28: no AI spend for now). No `ANTHROPIC_API_KEY` is set, so every score is rules only and nothing reaches Act now. Gemini's free tier was checked and rejected: its terms forbid unpaid use for apps serving UK, EEA or Swiss users and forbid sending personal information | When the founder wants labels |
| GDPR and ICO texts (fetch failed) | Before the Phase 4 beta ([privacy.md](privacy.md)) |

## Quartz gaps found

| Gap | Layer-3 answer | Status |
|---|---|---|
| Sidebar (OD-18) | Not in the registry (83 items, none a sidebar). `AppShell` in layer 3: Quartz's top bar and list container, no sidebar. Navigation arrives with the screens that need it | Stand-in built; report upstream |
| Retry for a failed job row | `ReplayButton` (Quartz's stand-in) | Planned (T-026) |
| Score cell, signal breakdown | `ScoreCell`, `SignalBreakdown` | Planned (Phase 3) |

## Session log

| Date | Session | Done | Next |
|---|---|---|---|
| 2026-12-14 | Documentation bootstrap | All docs and ADRs; research recorded with URLs; Quartz SHA recorded | T-001 |
| 2026-12-14 | T-001 | App skeleton, Quartz installed, layout, `AppShell`, `meaning.ts`; OD-18 answered (no Sidebar); skill paths confirmed; project ESLint ignores layer 1 (Quartz's own lint covers it) | T-002 |
| 2026-12-15 | T-002 | `npm run verify`, Vitest with one real test, CI (verify, npm audit, gitleaks); `@types/node` raised to 26 to match `.nvmrc` (Vitest's peer range); `.DS_Store` untracked | T-003 |
| 2026-12-15 | T-003 | `.claude/settings.json` (allow only commands that exist; ask for push and deploys; deny `.env` reads); `scripts/hook-check.sh` Quartz-lints each edited file (type check left to `verify`); PostToolUse exit 2 confirmed; `.claude/settings.local.json` git-ignored | T-004 |
| 2026-12-16 | T-004 (part) | Docker Desktop installed but blocked (VT-x off in the BIOS); Supabase CLI 3.6.0 pinned; `supabase init` (`config.jsonc`); `.env.example`; `gen:types`; TST-150 bundle check in CI; CLI commands confirmed from `--help` (`db reset --remote` hits a hosted project, so it always asks); stack in CI moved to T-007 | Finish T-004 |
| 2026-12-18 | T-004 (finish) | VT-x on; `supabase start` (all services), `db reset` and `gen:types` run; `gen-types.mts` now creates `core/`; first `core/database.types.ts` committed; `pg_cron`, `pg_net`, `pg_trgm` available locally. Founder: seed moves to T-007; keep the CLI's standard stack (not its experimental one) | T-005 |
| 2026-12-18 | T-005 (part) | `/api/health` with `lib/server/project-ref.ts` and its test; `main` protected (required `verify`, admins included); OD-16 closed (public repo); ADR-022: `murmur-prod` waits for Phase 4 | Founder's Vercel and Supabase clicks, then finish T-005 |
| 2026-12-18 | T-005 (finish) | `murmur-dev` and Vercel set up by the founder; preview `/api/health` shows `ok`; health check moved to `/auth/v1/health` (hosted `/rest/v1/` needs a secret key); extensions available on `murmur-dev`; read-only Supabase connector for agents | T-006 |
| 2026-12-18 | T-006 | Theme: `theme-script.ts` in `<head>` (cookie override, else the device setting; no flash; pages stay static), `ThemeSwitch` on `/settings/appearance`, 4 script tests; ADR-006 and design-system.md updated (the server doesn't read the cookie) | T-007 |
| 2026-12-18 | T-007 | Tenancy migration (3 tables, `is_member`, RLS, sign-up trigger per ADR-023, invite/accept/remove/role functions with last-owner and 20-a-day rules); `seed.sql` (a, b, c @test); 31 pgTAP tests in `npm run test:db`, now part of `verify` and CI; types regenerated | T-008 |
| 2026-12-18 | T-008 | `supabase/tests/rls.test.sql`: TST-010 for all 3 tables as `a@test` and signed out (read/add/change/delete on B), control check, function checks, 2 meta-tests; proven failing with a loosened policy and with an untested table. Founder: T-011 before T-009 | T-011 |
| 2026-12-18 | T-011 (built) | TST-110 in CI (`supabase start` on empty + `scripts/test-new-migrations.sh` on main's schema and seed); `deploy-db.yml` (by hand, from `main`, dry run by default, dev only); merge rule recorded in development.md. First deploy run waits for the `DEV_DB_URL` secret | T-010 |
| 2026-12-19 | T-010 | `core/log.ts` (fixed fields, masks emails/tokens), `core/pipeline/run.ts` (`runJob` + `restRunStore`), `job_runs` and `audit_log` (append-only, written by triggers on the tenancy tables); RLS suite now 5 tables; `audit.test.sql`; local `db reset` no longer asks | T-012 |
| 2026-12-19 | T-012 | `feature_flags` (global or per workspace, no client access, audited by trigger); `core/flags.ts` (`createFlags` with a 30 s cache, `restFlagLoader`); TST-194 against the local table; `core/local-stack.ts` shared by the database-backed unit tests | T-014 |
| 2026-12-19 | T-014 | `scripts/db-dump.sh` (data of `public`+`auth`, gpg AES256, outside the repo, file named by migration version); restore runbook; drill passed locally (99 db tests on the restored copy). Schema dumps drop the `auth.users` trigger, so restores rebuild tables from migrations. ADR-016 left Proposed for the founder | T-009 |
| 2026-12-19 | T-011 (deploy) | `DEV_DB_URL` added by the founder; Deploy database dry run then real run on `murmur-dev`; connector confirms 6 tables (RLS on), 3 migrations, sign-up trigger | T-009 |
| 2026-12-19 | T-009 (built) | ADR-024 (email link + Google; closes OD-14); `proxy.ts`, `/sign-in`, `/auth/callback` (token_hash or code), account menu (switch, sign out), `/settings/members` (invite link, roles, remove, leave), `/invite/<token>`; `workspace_people()`; local e2e sign-in via Mailpit | T-009 click-through, T-028 |
| 2026-12-19 | T-009 (live check) | Hosted setup: Site URL, redirect URLs, Google client (Testing mode). Templates skipped: editing needs custom SMTP. Founder click-through on the live site passed (Google, invite, accept, switch, remove) | T-028 |
| 2026-12-19 | T-028 (paused) | Built Continue with Claude (Supabase custom OIDC `custom:claude`), then the founder paused other sign-in methods. PR #16 closed, branch kept | T-013 |
| 2026-12-19 | T-015 | `core/http/client.ts`: `http()` with a required timeout, opt-in retries (jitter, Retry-After up to 30 s), `onAttempt` for the breaker; lint bans bare `fetch`; health, flags and run store moved onto it. Edge Functions import `core/` directly via `_shared/` (checked with `functions serve`; deploy not yet). T-013 skipped (no Slack yet) | T-016 |
| 2026-12-19 | T-016 | `*_content_schema.sql`: 8 tables with RLS (topics and sources for members; posts, engagement and stories readable through a visible topic post; raw payloads and source state system-only). RLS suite now 14 tables (plan 136), proven to fail with a loosened posts policy; TST-110 passes | T-017 |
| 2026-12-19 | T-017 | `SourceAdapter` types; HN adapter (Algolia search and engagement, Firebase for deletions; HTML turned into plain text; ids checked as numbers); 11 contract tests on recorded fixtures (proven to fail when text stripping breaks); Algolia facts confirmed by recorded responses; `.ts` imports in `core/` with `allowImportingTsExtensions`, loaded by `functions serve` | T-018 |
| 2026-12-19 | T-018 | RSS 2.0, RSS 1.0 and Atom adapter (regex reader, no XML library; summary only; http(s) links only); conditional GET (real 304s seen from two feeds); `feedUrl()` checks config (no private hosts; Google News only with the flag); shared helpers moved to `core/adapters/shared.ts`; 14 RSS contract tests (proven to fail when ETag or link checks break). Found: Google News feeds forbid non-personal use, so OD-19 now recommends no | T-019 |
| 2026-12-19 | OD-19 | Founder: Google News on for personal use, removed later. Migration turns `source.google_news_rss` on; turning it off is a Phase 4 dependency | T-019 |
| 2026-12-20 | T-019 | `collect`: migration (topic_sources work-item columns, `job_locks`, claim/lock/replay/invoke functions, pg_cron every 15 min), `core/pipeline/collect.ts` + `retry.ts`, `core/rest.ts` (secret key in `apikey` only), Edge Function `collect` (checks the key itself), Deploy database now deploys functions too. 9 unit + 2 local-DB tests, 14 pgTAP checks; RLS suite 15 tables (plan 144). Locally: cron fired every 15 min, collect stored HN, blog and Google News payloads; a wrong key gets 401. ADR-025 accepted (founder, 2026-12-20) | T-020 |
| 2026-12-20 | T-020 | Normalise inside collect (ADR-026): `store_fetch` stores the payload, upserts posts (rewrites only real changes) and engagement snapshots in one transaction; unreadable payloads are kept and fail the pair; `canonicalUrl()`; `language` from the feed. TST-190 for normalise proven to fail without the "only if changed" rule. ADR-025 accepted (PR #24). Founder: "merge on your own" for this run | T-021 |
| 2026-12-20 | T-021 | `dedupe_posts` (same url_hash, else trigram ≥ 0.8 within 48 h, else a new story; one transaction under an advisory lock); `process` Edge Function every 5 min; shared `_shared/job.ts` key check (collect uses it too); unused `_shared/http.ts` removed. 10 pgTAP checks, 48 h test proven to fail without the window. Locally: 977 posts collected, 500 deduped in one run. Found: the local Edge runtime needs a restart to see new files | T-022 |
| 2026-12-20 | T-022 | Gate rules once in `core/domain/gate.ts` (case and accents ignored, whole words, phrases across spaces, excludes anywhere, keyword before competitor); `matchBatch` checks only Topics that collect from the post's source and feed; `posts_to_gate` and `save_gate` (once, TST-190); `process` takes the job lock. Locally 663 posts → 418 topic posts. Found: the first `collect` after a cold start of the local Edge runtime hit the CPU limit once and was killed, leaving its `job_runs` row `running` (two fresh runs then took 6–7 s and passed). Normalise costs about 100 ms, so it isn't the cause. Stuck `running` rows wait for the watchdog (T-025) | T-023 |
| 2026-12-20 | T-023 | `npm run replay` (`scripts/replay.mts`, `core/pipeline/replay.ts`): `normalise` re-stores raw payloads in a range through `store_fetch` (rewrites only real changes); `gate` requeues posts so `process` regates them, which is also the backfill for a new Topic. No dedupe replay (would double-count stories). Refuses hosts other than local and murmur-dev without `--allow-production`; writes `audit_log` `replay.ran` and `job_runs`. TST-193 for normalise and gate | T-024 |
| 2026-12-20 | T-024 | Breaker and hourly rate budget inside collect (`core/pipeline/breaker.ts`; RSS has no breaker, ADR-027); `topic_sources.last_success_at`; `source_status()` for members; Sources page; `/ops/sources` behind `OPERATOR_USER_IDS` (non-operators get the not-found page, HTTP 200 since it streams; no data); `DegradedAlert` in `AppShell`. Checked by rendering the pages locally with a minted a@test session; not checked at 390 and 1280 wide (no browser here) | T-025 |
| 2026-12-20 | T-026 | `v_dead_letters` (collect pairs for now); `/ops/dead-letters` with `ReplayButton` (Quartz coverage gap: secondary small Button naming the item) calling `replay_topic_source` with the operator as actor; operator links in the account menu. Checked: page rendered with a dead pair; the action called through Next's action endpoint returned 404 for b@test (nothing changed) and replayed for a@test with the audit row. T-025 skipped: needs the Slack webhook | T-027 |
| 2026-12-20 | T-027 | `run_retention()` for raw payloads: 30 days, at most 20,000 a run, pg_cron daily 03:00 UTC, own `job_runs` row, failure recorded and nothing deleted. TST-202 for raw payloads. OD-15 decided by the founder: 30 days | T-013 |
| 2026-12-21 | T-013 | `watchdog` Edge Function on pg_cron (every 5 min): "job silent" only, one Slack message per problem (`ops_alerts`), `core/ops/alert.ts` (Slack, 10 s timeout, 2 retries); `/api/health` checks the DB through `watchdog_last_ok()` and says `degraded` after 15 min without a watchdog run. Checked locally with a fake Slack listener and next dev. Not deployed: dev deploy still waits on the T-019 steps | T-025 |
| 2026-12-23 | T-013 | Founder rotated the ops Slack webhook and ran Deploy database (grants + PR #35). `job_runs` on murmur-dev: all three jobs `ok`, watchdog every 5 min. Slack delivery not seen yet | health check |
| 2026-12-23 | T-013 | `Health check` workflow: every 30 min, curl `/api/health` (15 s timeout, 2 retries), fail unless `status` is `ok`. The live site's health already said `ok` (murmur-dev). Not run on GitHub before merge: scheduled and manual runs only work from `main` | T-025 |
| 2026-12-24 | T-025 | Canary (migration: system workspace, HN Topic "github"); `freshness_p95()` (published → matched until Phase 3); `ops_problems()` with source down, dead letters, freshness, canary stale, DB size; watchdog posts each problem once. pgTAP `symptoms.test.sql` (11 checks, TST-040 fixed clock). Founder decided: no stuck-running check, any dead letter alerts. Not on murmur-dev until Deploy database | Phase 2 exit gate |
| 2026-12-24 | T-029 | Topics page (`/topics`): list, create, soft delete with confirm; `core/domain/topic.ts` validation (TST-198 part, 4 tests); unique live name per workspace (migration). HN only. Checked in Chrome locally; 516 and 1280 px | T-030 |
| 2026-12-25 | T-030 | Deploy database #17 (unique-name index on dev). Plain inbox on `/`: newest 100 matches, Topic, source, UTC time, http(s) links only, deleted Topics left out. Checked in Chrome locally with test rows | Phase 2 exit gate |
| 2026-12-25 | T-031 | `core/domain/score.ts`: scoring v1, pure; 6 tests (worked examples 92 and 88, boundaries, rules only). OD-21 opened (intent phrases) | T-032 |
| 2026-12-25 | T-032 | `scores` table, inbox columns; rules-only scoring as the last step of `process`; inbox ordered by score, FYI out; long posts wrap. pgTAP score (10), process.db test, RLS +9 | Phase 2 exit gate |
| 2026-12-25 | T-033 | Deploy #19 failed (Deno import endings), fixed in #44, deployed in #20. Hourly `engagement` job + re-score queue; unchanged totals store no row; FYI listed below the inbox | Phase 2 exit gate |
| 2026-12-25 | T-034 | Deploy #22 (re-scoring live on dev). Post detail page with a plain reason and points per signal; inbox rows link to it | Phase 2 exit gate |
| 2026-12-25 | T-035 | `feedback` table and `set_feedback()`; Useful / Not useful on the post page; RLS suite +9, pgTAP feedback (7) | Phase 2 exit gate |
| 2026-12-25 | T-036 | Deploy #24 (feedback live). Edit a Topic; trigger requeues its matches; score step unmatches those that no longer fit | Phase 2 exit gate |
| 2026-12-26 | T-037 | Deploy #26 (Topic edit live). Cleanup: 390 px check of inbox, post and Topics pages; a body-only post now shows its whole body and long words wrap; `io()` in `supabaseServer` ends the dev `Date.now()` warning | Phase 2 exit gate |
| 2026-12-26 | T-038 | RSS feeds per Topic: HN on or off and feed URLs in the Topic form, each new feed fetched once; feed fetches check the resolved address and every redirect | Phase 2 exit gate |
| 2026-12-26 | T-039 | Deploy #28 (RSS live; PostgreSQL feed on the Postgres Topic collected and scored on murmur-dev). Fixed address: production already runs on `murmur-dev`; ADR-022 amended, development.md says so | T-040 inbox filters |
| 2026-12-26 | T-040 | Inbox filters: Topic picker, Act now and Review / FYI switch with counts, 50 a page; filters in the address | Phase 2 exit gate |
| 2026-12-26 | T-041 | Match preview in the Topic form (REQ-012 first part). Migration `preview_posts(ws)` (security definer: own feeds' posts and own matches only; pgTAP `match_preview.test.sql`). Founder added 14 feeds on murmur-dev (all fetched clean at 12:00). Needs Deploy database | Phase 2 exit gate |
| 2026-12-27 | T-042 | Size check on murmur-dev (2026-12-26): 37 MB of 500, growing ~19 MB a day (raw payloads ~11, mostly hourly Mastodon feed copies; posts and scores ~8), full by about 2027-01-20. Retention: raw payloads 7 days (OD-15 changed by the founder), never-matched posts 7 days (4,100 of 6,200 posts had no match). TST-202 extended (13 checks). Needs Deploy database | Phase 2 exit gate |
| 2026-12-27 | T-044 | Bluesky collector, pulled forward from Phase 4 by the founder (2026-12-27: the inbox had no Act now posts because every source was articles). Public search on `api.bsky.app` with no account; `cursor` is refused (403) without one, so search pages back with `until`. Adapter, TST-100 contract test (7 cases, recorded fixtures), Topic form checkbox. Existing Topics collect from Bluesky only after it is ticked in their edit form. No migration | Phase 3 exit gate |
| 2026-12-27 | T-043 | Per-feed counts on the Topics page: migration `feed_counts(ws)` (security definer, own feeds only; pgTAP `feed_counts.test.sql`). Needs Deploy database | Phase 2 exit gate |
| 2026-12-27 | T-045 | AI labels ([ADR-028](decisions/ADR-028-label-after-rules-score.md), Proposed): migration `*_ai_labels.sql` (`ai_labels`, `label_inputs`, `save_label_requests`, `open_label_batches`, `save_label_results`, `score_inputs` with the label, `label` cron every 10 min); `core/ai/label.ts` (prompt `label-v1`, schema, output check, caps); `core/pipeline/label.ts`; Edge Function `label` with the Anthropic SDK. Tested: unit (fault injection, caps), pgTAP `ai_labels.test.sql`, and the real function locally against a fake Batch server (send, then store and re-queue). **Founder steps:** Deploy database; set a Console spend limit; add `ANTHROPIC_API_KEY` to murmur-dev's Edge Function secrets. Without the key nothing is labelled | Phase 3 exit gate |
| 2026-12-28 | T-045 fix | PR #58: a `label` run with no API key is now recorded, so the watchdog doesn't call it silent. Deploys #37 to #40 | |
| 2026-12-28 | T-046 | Threads collector ([ADR-029](decisions/ADR-029-threads-source.md), founder decision): adapter, TST-100 contract test (fixtures from Meta's documented example, not recorded), source checks migration, "Collect from Threads" (off by default). **Founder steps:** finish the Meta app (Threads use case, `threads_basic`, `threads_keyword_search`, yourself as tester); make a long-lived token; add it as `THREADS_ACCESS_TOKEN` in murmur-dev's Edge Function secrets; tick Threads on a Topic; record the screencast for App Review. Refresh the token before 60 days | Meta App Review |
| 2026-12-31 | T-046 live run | Token in murmur-dev; Threads ticked on Postgres. Meta refuses search: `403: Application does not have permission for this action (code 10)` (PR #60 now records Meta's reason). Testers cannot search before App Review, unlike the docs suggested. The pair is a dead letter; replay it from Sources after approval | App Review |
| 2026-12-31 | T-047 | Public privacy notice at `/privacy` for Meta's App Review (privacy policy URL; deletion steps at `/privacy#deletion`). Operator Pixel Shelf, contact pxlshelf@gmail.com (founder). **Founder steps:** in the Meta app, set the privacy policy URL and the data deletion URL, add an app icon, then submit `threads_keyword_search` for review | Meta App Review |
| 2026-12-31 | T-048 | Production moves to `https://murmur.pxlshelf.com` (Cloudflare DNS to Vercel; the old `pxlshelf-murmur.vercel.app` still works). Supabase Site URL and redirect list updated; the health check calls the new domain. Use the new domain in the Meta app (privacy and deletion URLs) | Meta App Review |
| 2027-01-02 | T-049 | Meta callbacks: `/api/meta/uninstall` and `/api/meta/delete` check Meta's signed request and answer in Meta's shape; nothing to delete (docs/privacy.md). **Founder steps:** copy the Threads app secret (Meta app → Use cases → Access the Threads API → Settings) into Vercel as `THREADS_APP_SECRET` (Production and Preview), redeploy; then in the same Meta settings set Uninstall callback `https://murmur.pxlshelf.com/api/meta/uninstall` and Delete callback `https://murmur.pxlshelf.com/api/meta/delete` | Meta App Review |
