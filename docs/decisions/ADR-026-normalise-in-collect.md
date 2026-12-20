# ADR-026: Normalise inside collect

- **Status:** Accepted (decided by the T-020 session under the founder's "merge on your own", 2026-12-20; the founder can reverse it)
- **Date:** 2026-12-20
- **Deciders:** T-020 session
- **Requirements:** REQ-025, REQ-026, TST-190

## Context

The plan had `process` (every 5 minutes) normalise posts from stored raw payloads. A post row
needs its `external_id`, which only the adapter's `normalise()` knows, so a "fetched" post can't
exist before normalising. That would need a second work queue over `raw_payloads`. Meanwhile
`normalise()` is pure: no network and no clock, and it is quick.

## Decision

`collect` normalises each response right after fetching it. One database call, `store_fetch`,
does it in one transaction:
1. it stores the raw payload once (`unique (source, request_key, content_hash)`);
2. it upserts each post on `(source, external_id)` with `stage = 'normalised'`, rewriting a row
   only when a field really changed;
3. it adds an engagement snapshot at the fetch time.

A payload the adapter can't read is still stored with no posts (so a fixed parser can replay
it), and then the pair fails and backs off like any other collect failure. `process` starts at
dedupe. The canonical URL rule is `canonicalUrl()` in `core/pipeline/normalise.ts`.

## Consequences

- No queue on `raw_payloads`; posts appear one stage sooner.
- A changed source shape shows on that pair (`last_error`, then a dead letter), not on a separate
  normalise item.
- `posts.stage = 'fetched'` is not used. It stays in the check for now; drop it with the next posts
  migration if nothing needs it.
- `published_at` is kept from the first time a post is seen, so a feed without dates doesn't move
  it on every fetch.

## Alternatives considered

- **A normalise queue on `raw_payloads`** (status, attempts, leases): two more moving parts for
  work that takes microseconds. Lost.
- **Normalise in TS, then upsert through PostgREST:** an upsert there rewrites every row it
  touches, and the raw payload, posts and snapshot would be three separate requests. Lost.

## Links

[architecture.md](../architecture.md#pipeline), `supabase/migrations/20261219205107_store_fetch.sql`
