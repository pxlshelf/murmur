# Development

How to set up, run, check and ship. **Commands are `[OPEN]` until the stack exists** (OD-20):
the tasks that create each one are named, and each task updates this file.

## Prerequisites

| Tool | Why | Status |
|---|---|---|
| Node.js (LTS) and npm | Next.js app, scripts, tests | Node 26 (`.nvmrc`, T-001); npm 12 |
| A Docker-API container manager (OrbStack, Docker Desktop, Rancher Desktop, Podman or colima) | `supabase start` needs one ([integrations.md](integrations.md#supabase)) | CONFIRMED requirement. On Windows, Docker Desktop also needs hardware virtualization (VT-x) on in the BIOS; without it the engine never starts (`HCS_E_HYPERV_NOT_INSTALLED` in its backend log). Check: `(Get-CimInstance Win32_Processor).VirtualizationFirmwareEnabled` prints `True` |
| Supabase CLI | Local stack, migrations, types, function deploys | **3.6.0, a pinned dev dependency** (`supabase` in `package.json`, T-004): `npm ci` installs it, run it as `npx supabase …`. No global install, so local and CI use one version |
| Git and a GitHub account (personal, so Vercel Hobby can connect it) | Source control, CI | |
| Claude Code on Claude Pro | The builder ([ADR-017](decisions/ADR-017-claude-code-on-pro.md)) | |

No Docker? Use the `murmur-dev` project as the sandbox instead ([ADR-015](decisions/ADR-015-local-sandbox.md)).
That's slower and shared, so run destructive tests only locally.

## Environment variables (names only, never values)

`.env.example` lists these (T-004) and is the one list of names: `npm run check:bundle` treats each
name without `NEXT_PUBLIC_` as server-only. Real `.env*` files are git-ignored; `.gitignore`
re-includes only `.env.example`.

| Name | Where | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | app (browser) | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | app (browser) | No (RLS protects data) |
| `SUPABASE_SECRET_KEY` | server only (`sb_secret_…`; Edge Functions get theirs automatically as `SUPABASE_SECRET_KEYS`). It goes in the `apikey` header, never as a Bearer token | **Yes** |
| `ANTHROPIC_API_KEY` | Edge Functions only | **Yes** |
| `RESEND_API_KEY` | Edge Functions only | **Yes** |
| `RESEND_WEBHOOK_SECRET` | app route handler | **Yes** |
| `TOKEN_ENCRYPTION_KEY` | Edge Functions and server (encrypts webhook URLs, later OAuth tokens) | **Yes** |
| `OPS_SLACK_WEBHOOK_URL` | Edge Functions | **Yes** |
| `OPERATOR_USER_IDS` | server. Comma-separated user ids that may open `/ops/*`; empty means nobody | No |
| `APP_BASE_URL` | server, Edge Functions (links in alerts) | No |
| `YOUTUBE_API_KEY`, `BLUESKY_*`, `REDDIT_*` | Edge Functions (Phase 4) | **Yes** |

Local values come from `supabase start` output and test keys. **Production keys never go in a
local file or an agent session** ([security.md](security.md#secrets)).

## Commands

| Command | Does | Created by | Status |
|---|---|---|---|
| `npm run verify` | Type check, Quartz lint, lint, unit tests (Vitest), then the database tests (`test:db`). **Needs the local stack running** (`npx supabase start`) since T-007 ([testing.md](testing.md#the-verify-command)) | T-002 | CONFIRMED (T-007) |
| `npm run test:db` | Database tests: runs every `supabase/tests/*.sql` (pgTAP) against the local stack, inside a transaction that is rolled back | T-007 | CONFIRMED (T-008: 65 tests in 2 files, about 2 s) |
| `npm run dev` | Next.js dev server on port 3000 (`-- --port N` for another) | T-001 | CONFIRMED (T-001) |
| `npm run build` | Production build | T-001 | CONFIRMED (T-001) |
| `npx eslint .` | Project lint (Next.js rules; ignores Quartz's layer-1 files, which the Quartz lint covers) | T-001 | CONFIRMED (T-001) |
| `npx eslint -c quartz.eslint.config.mjs .` | Quartz lint alone | T-001 | CONFIRMED by Quartz's lint config |
| `npx supabase start` / `npx supabase stop` | Local stack. `-x <service>` skips services (e.g. `studio`, `logflare`, `vector`) on a low-memory machine | T-004 | CONFIRMED (T-004, Docker Desktop 4.103.0, all services, no `-x` needed). The first start pulls the images: more than 10 minutes |
| `npx supabase db reset` | Reset the local DB to the migrations, then run `supabase/seed.sql` (`db.seed.sql_paths` in `config.jsonc`; `--no-seed` skips it). **`--remote` resets a hosted project instead: never** | T-004 | CONFIRMED (T-004: resets; with no seed file it prints `no files matched pattern: supabase/seed.sql` and goes on). It restarts the containers, so a command run straight after may fail once: run it again |
| `npx supabase migration new <name>` | Empty migration file in `supabase/migrations/` | T-004 | CONFIRMED (T-007). Then write the SQL and run `db reset` to apply it |
| `npm run gen:types` | `scripts/gen-types.mts`: local DB types into `core/database.types.ts`, written only if the CLI succeeds (60 s timeout) | T-004 | CONFIRMED (T-004: writes the file in about 3 s; no stack: exits 1, writes nothing). Commit the output |
| `npm run check:bundle` | After `npm run build`: fails if any server-only name from `.env.example` appears under `.next/static` (TST-150) | T-004 | CONFIRMED (T-004: passes on the build; fails on a planted name) |
| `bash scripts/test-new-migrations.sh [base]` | TST-110: rebuilds `base`'s schema (default `origin/main`) with its seed data, then applies only this branch's new migrations, the way a real deploy meets them. Runs in CI after `verify`. Afterwards run `npx supabase db reset` to get the normal seed back | T-011 | CONFIRMED (T-011: from `271b4e9`, the tenancy migration applies; with no new migrations it exits 0) |
| Deploy database (GitHub Actions, by hand) | Applies `main`'s migrations to `murmur-dev` (`DEV_DB_URL` secret). Dry run by default. See [operations.md](operations.md#deploy) | T-011 | CONFIRMED (2026-12-19: dry run, then real run on `murmur-dev`) |
| `DUMP_PASSPHRASE=... bash scripts/db-dump.sh <folder>` | Encrypted data dump outside the repo, before a risky migration (add `DB_URL=` for a hosted database). Restore steps: [operations.md](operations.md#manual-dump-and-restore) | T-014 | CONFIRMED (T-014: local dump restored; 99 database tests pass on the copy) |
| `npm run replay -- --stage … --from … --to …` | Replay a stage | T-023 | `[OPEN] OD-20` |
| `scripts/db-dump.sh` | Manual encrypted dump | T-014 | `[OPEN] OD-20` |

## Local sandbox

- Local Supabase in Docker with `supabase/seed.sql` (T-007): users `a@test` (owner of
  Workspace A), `b@test` (owner of Workspace B) and `c@test` (member of A), with fixed IDs
  `00000000-0000-0000-0000-00000000000a` / `…0b` / `…0c`. Each also has their own "My workspace"
  from the sign-up trigger. No passwords: to sign in as one locally, request an email link and
  open it in Mailpit (http://127.0.0.1:54324). Topics arrive in Phase 2, the canary workspace in
  T-025.
- **Run the app locally (T-009):** `.env.local` needs `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` from `npx supabase status` (`API_URL` and `ANON_KEY`; local demo
  values, not secrets). Then `npm run dev` and open http://localhost:3000 (on 127.0.0.1 Next.js blocks its dev scripts,
  so menus and dialogs don't work). The sign-in form refuses `a@test` (it wants a dot after the @);
  make a link with the local Auth admin API instead: `POST /auth/v1/admin/generate_link`
  `{"type":"magiclink","email":"a@test"}` with the local service key, then open
  `/auth/callback?token_hash=<hashed_token>&type=magiclink&next=/topics`. Google sign-in isn't set up locally.
- **Edge Functions locally:** the stack mounts each file a function imports when it starts, so after
  adding a new file under `core/` run `npx supabase stop` and `npx supabase start`, or the local
  function fails with "Module not found". Relative imports in `core/` need the `.ts` ending (Deno);
  `npm run verify` lints for it.
- **The watchdog locally (T-013):** it has no Slack webhook locally, so each local run fails with
  "OPS_SLACK_WEBHOOK_URL is not set" in `job_runs`. That's expected. It accepts only
  `https://hooks.slack.com/…` values, so a wrong value fails the run with a plain message (never
  the value itself: the URL is a secret). Its sending is tested with a fake sender in
  `core/ops/watchdog.db.test.ts`. Never put the real webhook in a local file.
- Recorded source responses in `tests/fixtures/`; **tests never call real APIs.**

### Scheduled jobs

Jobs run on a timer ([ADR-025](decisions/ADR-025-job-lock-and-cron-auth.md)), in plain words:
- pg_cron (inside the database) calls `public.invoke_job('<job>')` on a schedule. That sends a
  request to the job's Edge Function with the secret key, which it reads from Vault.
- `collect` runs every 15 minutes. It takes the job lock, leases up to 20 due Topic × source
  pairs, searches each source, stores the raw responses and sets the next time (60 minutes for HN
  and RSS). A pair that fails waits longer each time; after 6 failures it is "dead" and stops until
  an operator replays it: `select public.replay_topic_source('<pair id>', '<your user id>');`
  (this writes an `audit_log` row).
- `process` runs every 5 minutes. For now it dedupes posts into stories (T-021); the relevance gate
  joins it in T-022.
- Every run writes a `job_runs` row. The pairs' own state is on `topic_sources` (`status`,
  `attempts`, `last_error`, `next_collect_at`).

**Locally:** the seed adds a Topic "Supabase" in Workspace A with HN, the Supabase blog feed and
Google News. Cron works once Vault has its two secrets. Run this once after each `db reset` (the
key is the stack's fixed demo key):

```bash
KEY=$(npx supabase status -o env | grep '^SECRET_KEY=' | cut -d'"' -f2)
docker exec $(docker ps --format '{{.Names}}' | grep supabase_db) psql -U postgres -c \
  "select vault.create_secret('http://api.supabase.internal:8000', 'project_url'); select vault.create_secret('$KEY', 'secret_key');"
```

To run collect now instead of waiting: `select public.invoke_job('collect');` in the local SQL
editor (Studio, http://127.0.0.1:54323). This calls the live HN API and feeds.

**Restart the local stack after adding a function or a `core/` file** (`npx supabase stop`, then
`npx supabase start`). The local Edge runtime doesn't see files created after it started: a new
function answers 404 "Function not found", and a new imported file gives a 503 `BOOT_ERROR`. Its
logs say which file: `docker logs supabase_edge_runtime_murmur`.

**Run `npx supabase db reset` before `npm run verify` after a local collect.** Collected posts
make real stories in Workspace A, and the RLS test that counts story rows then fails.

**Local and hosted differ on table grants.** The local stack gives `service_role` (the secret
key) every table by default; hosted murmur-dev does not. So a job can pass locally and get 403 on
dev. Migration `20261222090000_service_role_grants.sql` grants it, now and for new tables. Grants
for `authenticated` and `anon` are always written out in each migration.

**murmur-dev (founder, once):**
1. GitHub → Settings → Secrets and variables → Actions: add `SUPABASE_ACCESS_TOKEN`, a token
   from https://supabase.com/dashboard/account/tokens. Never paste it into a chat.
2. Run **Deploy database** (dry run, then real). It applies the migrations, then deploys the Edge
   Functions.
3. In the murmur-dev SQL editor, add the two Vault secrets: `project_url` =
   `https://qqnceukkrfngmmypmafz.supabase.co`, and `secret_key` = the secret key from Settings →
   API Keys. Type the key into the editor yourself; never into a chat or a file:
   `select vault.create_secret('<project url>', 'project_url'); select vault.create_secret('<secret key>', 'secret_key');`

### Sign-in setup

How sign-in works ([ADR-024](decisions/ADR-024-sign-in-methods.md)), in plain words:
- `proxy.ts` runs before every page. It keeps the session fresh and sends signed-out visitors to
  `/sign-in` (except `/sign-in`, `/auth/*` and `/api/health`). Pages and actions still check the
  user themselves (`lib/server/auth.ts`); the database's RLS is the real guard.
- `/sign-in`: email link or Google. Both come back to `/auth/callback`, which signs you in and
  goes to where you were heading (`next`, only paths on this site).
- The workspace you're in is a cookie (`murmur-ws`); the top-bar menu switches it.
- Members page: `/settings/members`. Invites make a link the owner copies and sends; the link opens
  `/invite/<token>`, which joins after sign-in.

Settings the **hosted** project needs (founder, in the Supabase dashboard; local ones are in
`supabase/config.jsonc`):
1. Authentication → URL Configuration: Site URL `https://murmur.pxlshelf.com`; Redirect
   URLs `https://murmur.pxlshelf.com/**`, `https://pxlshelf-murmur.vercel.app/**` (old address) and `https://*-pixel-shelf.vercel.app/**`
   (previews).
2. Email templates: **skipped for now.** On the free plan, Supabase lets you edit them only with
   your own mail sender (custom SMTP), and that needs a domain. The default email link still
   works, with one limit: **open it in the same browser that asked for it.** Once there's a
   domain, set the "Magic link" and "Confirm signup" templates to the link in
   `supabase/templates/magic-link.html`, and links work in any browser.
3. Google (done 2026-12-19). In Google Cloud, project `Murmur`:
   - Google Auth Platform → Get started: app name `Murmur`, audience **External**.
   - Clients → Create client: **Web application**, redirect URI
     `https://qqnceukkrfngmmypmafz.supabase.co/auth/v1/callback`.
   - Copy the Client ID and secret straight into Supabase → Authentication → Sign In / Providers →
     Google (never into a chat or a file).
   - Audience → Test users: add each Google email that may sign in. The app stays in **Testing**
     for now, and only listed emails can use Google. Publishing needs no Google review, because we
     only ask for name and email.
- Claude, Resend and Slack are faked in tests; for manual runs, dev keys with a Console spend
  limit and a test Slack channel.

## Git, pull requests and previews

- One branch and one PR per T-###; small commits per working step, so a bad session is one
  revert away.
- The repo is `pxlshelf/murmur`. Agents open PRs with the GitHub CLI (`gh pr create`), signed in as
  `pxlshelf`. **Merging is the founder's decision** (rule set 2026-12-18): an agent merges only
  when the founder says so ("merge it", or "merged" for a PR that is still open), only once
  `verify` is green, with `gh pr merge <n> --repo pxlshelf/murmur --merge`, and then checks the
  PR shows `MERGED` before branching. Never on its own initiative.
- `main` is protected (T-005, 2026-12-18): GitHub refuses a merge until CI's `verify` check is
  green, and that applies to admins too. The repo is public, and public repos get branch
  protection on GitHub Free.
- Every PR gets a Vercel preview (Preview env vars → `murmur-dev`, never production). The founder
  clicks through it before merging.
- **The founder's everyday address is `https://murmur.pxlshelf.com`** (production, on
  `murmur-dev` until `murmur-prod` exists: ADR-022 amendment). It updates on every merge to `main`.
  The domain is a Cloudflare DNS record for `pxlshelf.com` pointing at Vercel;
  `https://pxlshelf-murmur.vercel.app` still serves the same deployment.
- **Which database is this deployment using?** Open `/api/health` on it. It answers
  `{"status":"ok","project":"<ref>"}`: `<ref>` is the Supabase project ID (the part before
  `.supabase.co`), or `local` for the Docker stack. `down` (503) means Supabase's
  `/auth/v1/health` didn't answer OK within 3 s; `misconfigured` (503) means the Supabase variables aren't set. Production shows the
  `murmur-dev` ref until `murmur-prod` exists at Phase 4 ([ADR-022](decisions/ADR-022-prod-project-later.md), amended).
- PR description: task ID, REQ/NFR/FEAT IDs, the done-check command and its real output, screen
  captures at 390 and 1280 px in both themes for UI changes, docs updated.

## CI

`.github/workflows/ci.yml` (T-002): on pull requests and pushes to `main`, two jobs:
- `verify`: Node from `.nvmrc`, `npm ci`, `npm run verify`, `npm run build`, `npm run
  check:bundle` (TST-150, T-004), then `npm audit --audit-level=high` (the dependency scan; high
  and critical fail).
- `secret-scan`: gitleaks over the full history (`gitleaks/gitleaks-action`, free for personal
  accounts; an organisation-owned repo needs a free `GITLEAKS_LICENSE` secret).

Since T-007 the `verify` job starts the local Supabase stack first (Postgres and Auth; the other
services are skipped with `-x`), because `verify` now runs the database tests. The job's limit is
20 minutes. The repo is public, so GitHub Actions minutes are free; if it ever goes private, the
$12 a month budget applies, and a run over 8 minutes should cache the Supabase images first.

## Claude Code setup

Facts verified on 2026-12-14 ([integrations.md](integrations.md#claude-code-build-tooling)).

1. **`CLAUDE.md`** contains one line, `@AGENTS.md`: Claude Code auto-loads CLAUDE.md, not
   AGENTS.md.
2. **Quartz skill:** at `.claude/skills/quartz/SKILL.md`, where Claude Code discovers project
   skills (CONFIRMED in T-003: a new session lists `quartz`). The identical `.agents/skills/quartz/`
   copy is the installer's, for other agents; don't link or copy either.
3. **`.claude/settings.json`** (shared, committed, T-003). Read the file for the exact rules:
   - `allow`: `npm run verify`, `npm run gen:types`, `npm run check:bundle`, `npm run test:db`, the Quartz lint,
     `npx supabase start|stop|status`, plain `npx supabase db reset` (local only), and read-only git (`status`, `diff`, `log`, `show`,
     `branch`). Add a command here in the task that creates it, never before.
   - `ask`: `git push`, `supabase db push`, `supabase functions deploy`, `supabase link`,
     `vercel`. Each `supabase` rule is also listed with `npx `, since that is how the CLI runs here.
   - `deny`: reading `.env` and `.env.production*`; `supabase db reset` with `--remote`,
     `--linked` or `--db-url` (those wipe a hosted database). Plain `db reset` only rebuilds the
     local Docker copy, so it is allowed (founder, 2026-12-19: the prompt on every local reset
     was getting in the way).
   - Rules are evaluated deny → ask → allow. `Bash(x *)` also matches bare `x`, and each part of a
     compound command (`&&`, `;`, `|`) is checked on its own
     ([permissions](https://code.claude.com/docs/en/permissions)).
   - Hook: `PostToolUse` on `Edit|Write` runs `scripts/hook-check.sh`. That script Quartz-lints the
     edited `.js/.jsx/.ts/.tsx` file inside the project and exits 2 with the errors on stderr, which
     Claude sees after the edit ([hooks](https://code.claude.com/docs/en/hooks), CONFIRMED in
     T-003). The type check and project lint stay in `verify`: they cover the whole project and
     are too slow to run on every edit.
   - Personal additions go in `.claude/settings.local.json` (git-ignored).
4. Anything destructive or touching production stays prompt-only. Never add production commands
   to `allow`.
5. **Supabase connector (T-005):** Supabase's MCP server lets an agent query `murmur-dev` without
   any key in the session. It is set up per person, not committed:
   `claude mcp add --transport http supabase "https://mcp.supabase.com/mcp?project_ref=<murmur-dev ref>&read_only=true"`,
   then `/mcp` → supabase → sign in. `project_ref` locks it to `murmur-dev`, so it can never
   reach `murmur-prod`; `read_only=true` blocks writes. Turn writes on only for a task that
   needs them (T-011), and never point it at production.
6. **Claude in Chrome (added 2026-12-18, not yet used by an agent):** a browser extension that
   lets an agent drive the founder's own Chrome, with the founder's sign-ins. Use it to check UI on
   a Vercel preview (previews need a Vercel sign-in, which headless browsers lack) at 390 and
   1280 px, in light and dark. Load its skill first (`claude-in-chrome`), work in a new tab, and
   only on `localhost` and the project's `*.vercel.app` previews. Never use it on production
   dashboards, or for anything that pays, deletes or changes account settings.

## Conventions

- TypeScript `strict`; no `any` without a comment saying why.
- Validate input at every trust boundary (server actions, route handlers, job inputs, adapter
  outputs) with one schema library chosen in T-001 (`[OPEN] OD-20`; ASSUMED zod).
- Small modules; one business rule in one place (`core/domain`).
- No dead code, fake functionality or silent fallbacks. A fallback is explicit, recorded
  (`rules_only` with a reason) and visible.
- No dependency for a few lines of code.
- Every network call through `core/http` with a timeout.
