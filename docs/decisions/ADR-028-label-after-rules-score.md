# ADR-028: Score by rules first, re-score when the AI label arrives

- **Status:** Proposed (T-045 session, 2026-12-27; the founder accepts or reverses it)
- **Date:** 2026-12-27
- **Deciders:** T-045 session
- **Requirements:** REQ-032, REQ-035, R8, NFR-008

## Context

architecture.md had a topic post wait in a `labelling` stage for its Batch API label, with a
60-minute deadline before falling back to `rules_only`, and two jobs (`label-submit`,
`label-collect`) plus a `spend_daily` table. Scoring was already built (T-032) to run at once by
rules, and re-scoring already existed (T-033).

## Decision

- Every new match is scored by rules at once, as today. It enters the inbox without waiting for AI.
- One `label` job, every 10 minutes: store the results of ended batches, then send the next
  scored matches from the last 24 hours as one batch, best rules score first, while they fit
  under the caps.
- A good label puts its topic post back in the score queue; `process` re-scores it with the label.
  A failed label (invalid, errored, expired) leaves the rules score and stores the reason.
- No deadline: a late label is just a later re-score. No `labelling` stage.
- Spend today is summed from `ai_labels.cost_usd` (the high estimate until the result arrives,
  then the real cost). No `spend_daily` table.
- One attempt per post per prompt version: no retry of an invalid label.
- No API key in the project's secrets → the job labels nothing.

## Consequences

- The inbox is never slower because of AI. A post can move bucket once its label arrives, and
  each move is a stored score (R9).
- Posts with low rules scores may never be labelled on a busy Topic, because the cap is spent
  on the best ones first. That is the intent.
- When alerts exist (Phase 4), an alert may be sent on the rules score and not repeated after
  the label (one alert per Topic and post, ADR-013), as prd.md already says.

## Alternatives considered

The documented wait-then-score flow: slower inbox, a deadline to tune, and two more jobs.
Synchronous labels: about twice the cost, and 1,000 calls do not fit the 150 s Edge Function limit.
