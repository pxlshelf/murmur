# Decisions (ADRs)

One file per decision. Use [ADR-000-template.md](ADR-000-template.md). Founder decisions are
Accepted and aren't reopened without the founder. Proposed ADRs are recommendations awaiting the
founder.

| ADR | Decision | Status |
|---|---|---|
| [ADR-001](ADR-001-nextjs-on-vercel-hobby.md) | Next.js App Router on Vercel Hobby (D1); Pro trigger `OD-04` | Accepted |
| [ADR-002](ADR-002-team-workspaces.md) | Team workspaces from day one (D2) | Accepted |
| [ADR-003](ADR-003-intent-labels-as-kind-hues.md) | The five intent labels are Quartz's five kind hues (D3) | Accepted |
| [ADR-004](ADR-004-sonnet-why-act-now-only.md) | Sonnet why lines for Act now only (D4) | Accepted |
| [ADR-005](ADR-005-paid-networks-phase-6.md) | X, Instagram, TikTok, LinkedIn listening in Phase 6 as paid add-ons (D5) | Accepted |
| [ADR-006](ADR-006-dark-mode-follows-system.md) | Dark mode follows the system, with an override (D6) | Accepted |
| [ADR-007](ADR-007-quartz-design-system.md) | Quartz design system in three layers | Accepted |
| [ADR-008](ADR-008-supabase-platform.md) | Supabase platform; Pro trigger `OD-11` | Proposed |
| [ADR-009](ADR-009-claude-api.md) | Claude API: pinned models, Batch labels, validated JSON | Proposed |
| [ADR-010](ADR-010-modular-monolith.md) | Modular monolith | Proposed |
| [ADR-011](ADR-011-source-adapter-interface.md) | One adapter interface per source | Proposed |
| [ADR-012](ADR-012-job-runner.md) | pg_cron + Edge Functions with Postgres leases | Proposed |
| [ADR-013](ADR-013-alert-outbox.md) | Transactional outbox for alerts | Proposed |
| [ADR-014](ADR-014-email-and-slack.md) | Resend email and Slack incoming webhooks | Proposed |
| [ADR-015](ADR-015-local-sandbox.md) | Local sandbox on the Supabase CLI | Proposed |
| [ADR-016](ADR-016-backups-on-free-tier.md) | Backups on the free tier; when R2 holds | Proposed |
| [ADR-017](ADR-017-claude-code-on-pro.md) | Build with Claude Code on Claude Pro | Proposed |
| [ADR-018](ADR-018-scoring-model-v1.md) | Scoring model v1 | Proposed |
| [ADR-019](ADR-019-global-posts-tenant-links.md) | Global posts, per-Topic tenant links | Proposed |
| [ADR-020](ADR-020-reddit-official-api-only.md) | Reddit only via the official API after approval | Proposed |
| [ADR-021](ADR-021-free-tier-first.md) | Free tiers first; paid needs a measured trigger | Accepted |
| [ADR-022](ADR-022-prod-project-later.md) | Create `murmur-prod` at Phase 4 entry, not in T-005 | Accepted (amended 2026-12-26: production uses `murmur-dev` until then) |
| [ADR-023](ADR-023-signup-trigger.md) | A database trigger, not an app call, creates the workspace at sign-up | Accepted |
| [ADR-024](ADR-024-sign-in-methods.md) | Sign in with an email link and Google now; Claude next; password and ChatGPT later | Accepted |
| [ADR-025](ADR-025-job-lock-and-cron-auth.md) | Job lock as a row with an expiry; pg_cron calls jobs with the secret key from Vault | Accepted |
| [ADR-026](ADR-026-normalise-in-collect.md) | Normalise inside collect, in one transaction with the raw payload | Accepted |
| [ADR-027](ADR-027-breaker-per-upstream.md) | A breaker only for sources with one upstream; each RSS feed fails on its own | Accepted |
| [ADR-029](ADR-029-threads-source.md) | Threads through Meta's official keyword search; founder's token in a secret; off by default | Accepted |
| [ADR-028](ADR-028-label-after-rules-score.md) | Score by rules first, re-score when the AI label arrives; one label job, no deadline | Proposed |

Paid services and their ADRs: Vercel Pro (001), Supabase Pro and PITR (008, 016), Claude API
(009), YouTube quota audit and paid sources (011, 020), Resend paid (014), Claude Pro (017),
GitHub Actions overage (021).
