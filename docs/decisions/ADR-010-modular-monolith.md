# ADR-010: Modular monolith

- **Status:** Proposed
- **Deciders:** Founder to accept
- **Requirements:** all; supports AGENTS.md rule 2

## Context

One builder working with a coding agent. Few moving parts mean fewer ways to break.

## Decision

One repository; one Next.js app; one Supabase project per environment; shared `core/` modules
(domain, pipeline, adapters, ai, delivery, http) used by both the app and the Edge Functions. Module
boundaries and allowed dependencies are in [architecture.md](../architecture.md#modules). T-015
records how `core/` is shared between Node and Deno (direct import or a build step).

## How `core/` is shared with Edge Functions (T-015, 2026-12-19)

**Direct import, no build step.** An Edge Function imports `core/` by relative path, for example
`import {collectJob} from '../../../core/pipeline/collect.ts'`. Checked: `supabase functions
serve` (edge runtime 1.81, Deno 2.1) loads `collect` and `process` this way. (T-015 first did it
through a re-export file in `_shared/`; T-021 removed that file, because nothing used it.)
`supabase/functions/_shared/` now holds only what functions share among themselves: `job.ts`,
which checks the caller's key.

Rules that keep it working:
- A `core/` file that Edge Functions use takes only web APIs (`fetch`, `AbortSignal`, `URL`), no
  `node:` modules and no npm packages.
- Deno needs the `.ts` ending on relative imports, so `core/` files that Edge Functions use write
  their imports with `.ts` (for example `from '../../http/client.ts'`). `allowImportingTsExtensions`
  is on in `tsconfig.json` since T-017. Checked: `supabase functions serve` loaded
  `core/adapters/hn/adapter.ts`, which imports `core/http/client.ts` this way, and `npm run build`
  still passes.
- `supabase/functions/` is left out of the Node type check (`tsconfig.json`); Deno checks it.
- Not checked yet: `supabase functions deploy` bundling a file outside `supabase/functions/`.
  `collect` (T-019) is the first real function. The **Deploy database** workflow deploys it, and
  its first real run checks this on `murmur-dev`. If it fails, copy `core/` into `_shared/` with a
  script before deploy. `supabase functions serve` already runs `collect` from `core/` locally.

## Consequences

Simple deploys and one place for each rule. Boundaries are enforced by review and import lint
rules, not by network calls.

## Alternatives considered

Microservices (`[LATER]`: trigger is more than one team).

## Links

[structure.md](../structure.md)
