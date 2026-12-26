# ADR-022: Create `murmur-prod` at Phase 4 entry, not in T-005

- **Status:** Accepted; amended 2026-12-26 (see Amendment)
- **Date:** 2026-12-18
- **Deciders:** Founder (T-005)
- **Requirements:** NFR-011

## Context

T-005 planned two Supabase Free projects at once: `murmur-dev` and `murmur-prod`
([ADR-008](ADR-008-supabase-platform.md)). Nothing uses a production database until real users
arrive at the Phase 4 beta. A Free project pauses after a week with no activity (CONFIRMED,
[integrations.md](../integrations.md#supabase)), so an unused `murmur-prod` would sit paused and
need restoring, and its keys would exist months before anything needs them.

## Decision

- T-005 creates only `murmur-dev`. Vercel's **Preview** variables point at it.
- Vercel **Production** gets no Supabase variables yet, so a production deploy of `main` answers
  `/api/health` with `503 misconfigured`. That is expected until Phase 4.
- `murmur-prod` is created at Phase 4 entry, together with the move to Supabase Pro
  ([OD-11](../handoff.md#open-decisions)), so it never pauses once users rely on it.

## Consequences

- Easier: one project to look after; no production keys exist yet, so none can leak.
- Harder: the first real production setup happens in Phase 4. T-011's `deploy-db` workflow is
  dry-run against `murmur-dev` only until then.
- Test: at Phase 4 entry, a production deploy's `/api/health` must show the `murmur-prod` ref.

## Alternatives considered

- Create both now (the old plan): a paused project and early keys for no gain.

## Cost and upgrade trigger

No cost now. Creating `murmur-prod` follows OD-11's trigger (Phase 4 entry).

## Amendment (2026-12-26, T-039)

Vercel **Production** already has the `murmur-dev` variables: `/api/health` on
`https://pxlshelf-murmur.vercel.app` answers `{"status":"ok","project":"qqnceukkrfngmmypmafz"}`
(checked 2026-12-26). The founder set them for the T-009 live check. This is now the decision, not
an accident: until `murmur-prod` exists, the production address is the founder's fixed address for
using Murmur on `murmur-dev`, and it updates on every merge to `main`. PR previews still point at
`murmur-dev` too.

- Risk: anyone with the address reaches the sign-in page. Sign-in is by email link or Google
  (Testing mode, listed users only), and RLS keeps each workspace to its members.
- At Phase 4 entry, Production's variables move to `murmur-prod` before the first beta user; the
  test above (health shows the `murmur-prod` ref) still applies.

## Links

[ADR-008](ADR-008-supabase-platform.md), [operations.md](../operations.md),
[roadmap.md](../roadmap.md#phase-1-tasks)
