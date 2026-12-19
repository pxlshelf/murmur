# ADR-025: Job lock as a row, and how pg_cron calls jobs

- **Status:** Accepted (founder, 2026-12-20)
- **Date:** 2026-12-20
- **Deciders:** proposed by the T-019 session; founder to accept
- **Requirements:** NFR-003, REQ-025, TST-191, TST-192

## Context

- architecture.md said each job takes `pg_try_advisory_lock` at the start. Jobs are Edge
  Functions that reach the database through the REST API. Each REST call is its own short
  transaction on a pooled connection, so a session advisory lock can't be held for a whole run.
  It would stay on a pooled connection, or be released at once.
- Supabase's new secret keys (`sb_secret_…`) are not JWTs. They go in the `apikey` header; sent
  as `Authorization: Bearer`, the gateway rejects them, and the platform's `verify_jwt` check
  can't read them. Source: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
  (CONFIRMED, read 2026-12-20). The legacy `service_role` key in `apikey` alone is treated as
  signed out (seen locally, 2026-12-20). Legacy keys keep working only until the end of 2026
  (same page).
- Supabase's way to run a function on a schedule is pg_cron plus pg_net, with the URL and key read
  from Vault at call time. Source: https://supabase.com/docs/guides/functions/schedule-functions
  (CONFIRMED, read 2026-12-20).

## Decision

1. **Job lock = a row with an expiry.** Table `job_locks (job, holder, locked_until)`.
   `try_job_lock(job, run, ttl)` takes it if it is free or expired; `release_job_lock(job, run)`
   frees it (only for the run that holds it). A crashed run's lock expires by itself (5 minutes for
   `collect`).
2. **Item leases stay as designed:** `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)`, inside
   one database function per job (`claim_topic_sources` for collect).
3. **pg_cron → `invoke_job(name)` → `net.http_post`** to `/functions/v1/<name>`, with the secret
   key from Vault in the `apikey` header. Vault needs `project_url` and `secret_key`; without them
   the cron run fails and says why.
4. **Functions check the key themselves.** `verify_jwt` is off for them (`supabase/config.jsonc`).
   Each compares the `apikey` header with `SUPABASE_SECRET_KEYS.default`, which Supabase gives
   every function.
5. **Server code uses the secret key in `apikey` only** (`core/rest.ts`), never as a Bearer token.

## Consequences

- Overlapping cron runs still never double-process (TST-191 passes in SQL and with two real
  concurrent REST calls).
- One more table (`job_locks`, system-only, in the RLS suite).
- murmur-dev needs two Vault secrets before cron works (development.md "Scheduled jobs").
- Anyone who calls a job function without the secret key gets 401.

## Alternatives considered

- **Session advisory lock over a direct Postgres connection from the function**
  (`SUPABASE_DB_URL`): needs a Postgres driver from npm in `core/`, which ADR-010 rules out. It
  also breaks behind a transaction pooler. Lost.
- **`pg_try_advisory_xact_lock` inside the claim function:** it serialises claims only, not whole
  runs. Lost.
- **No job lock, leases only:** leases alone already stop double-processing, but TST-191 asks for
  one run at a time, and the lock also stops a pile-up of runs when the database is slow. Kept the
  lock.
- **Publishable key for cron, as in Supabase's example:** anyone could start a job. Lost.

## Links

[architecture.md](../architecture.md#one-run-at-a-time-leases-and-retries),
[development.md](../development.md#scheduled-jobs),
`supabase/migrations/20261219185634_collect_job.sql`
