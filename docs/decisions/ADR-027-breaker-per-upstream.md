# ADR-027: A breaker only for sources with one upstream

- **Status:** Accepted (decided by the T-024 session under the founder's "merge on your own", 2026-12-20; the founder can reverse it)
- **Date:** 2026-12-20
- **Deciders:** T-024 session
- **Requirements:** REQ-044, REQ-045, REQ-110, NFR-006

## Context

architecture.md gave every adapter a circuit breaker in `source_state`, one row per source. A
breaker stops calls to an upstream that is down. Hacker News, YouTube, Bluesky and Reddit are
one upstream each. "RSS" is not: every feed is a different site, so one blog going down would
open the breaker and stop every other feed of every workspace.

## Decision

- Only `hn`, `youtube`, `bluesky` and `reddit` open a breaker (`HAS_BREAKER` in
  `core/pipeline/breaker.ts`).
- An RSS feed that fails fails its own Topic × source pair: backoff, then a dead letter (T-019).
  The `rss` row in `source_state` still records the last success, the last error and the request
  budget.
- `collect` reads `source_state` at the start of a run and writes back what it changed at the
  end. The job lock makes it the only writer, so no row lock is needed.
- Users see a source's trouble per pair, named by the feed's site (`pairLabel`).

## Consequences

- One bad feed never hides the others.
- If a feed host like Google News goes down, each of its pairs backs off on its own, rather than
  being stopped together. That is fine at the current size.
- A breaker per host would cover it if many feeds ever share a host. Add one then.

## Alternatives considered

- **One breaker for all of RSS:** one broken blog stops every feed. Lost.
- **A breaker per feed host:** new rows keyed by host, for no measured need yet. Lost for now.

## Links

[architecture.md](../architecture.md), `core/pipeline/breaker.ts`
