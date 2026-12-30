# ADR-029: Threads as a source, through Meta's official keyword search

- **Status:** Accepted (founder decision, 2026-12-27 and 2026-12-28: "i really want to add the meta apps", "next is meta")
- **Date:** 2026-12-28
- **Deciders:** Founder
- **Requirements:** REQ-023 (more sources), TST-100

## Context

The founder wants Meta's apps. Of the three, only Threads has an official public post search
(integrations.md "Threads"). Instagram allows 30 hashtags a week (Phase 6, ADR-005) and Facebook
has no public post search. Threads was not in any phase of the plan.

## Decision

- Collect Threads with `keyword_search` (`search_type=RECENT`), one query per keyword, paging back
  with `until`, at most 3 pages a term a run. Official API only: no scraping.
- Meta's limit is 2,200 queries a rolling 24 hours per user, so the hourly budget is 90.
- The token is the founder's long-lived Threads user token, in the Edge Function secret
  `THREADS_ACCESS_TOKEN`, sent as a Bearer header. With no token there is no Threads adapter, and
  a Topic with Threads ticked fails that pair, so it shows on the Sources page.
- "Collect from Threads" is off by default in the Topic form.
- Search results carry no engagement counts, so Reach and Speed are "not available" (renormalised,
  as for RSS). Source prior 0.6, as Bluesky (PROPOSED).
- Not built: refreshing engagement and checking deletions by post id (the adapter throws if asked).

## Consequences

- Until Meta approves `threads_keyword_search`, search finds only the token owner's own posts.
  That is enough to record the screencast Meta's App Review asks for.
- shortcut: long-lived tokens last 60 days. The founder must refresh it (Meta's
  `refresh_access_token`) and paste it again before then; a token refresh job comes when Threads
  collects for real.
- Meta's Platform Terms forbid processing Platform Data "to perform, facilitate, or provide tools
  for surveillance", and require deleting it on a user's or Meta's request. Keyword monitoring for
  businesses is the use case Meta describes for keyword search, but App Review decides. Murmur
  never builds profiles of people, and raw payloads are deleted after 7 days.

## Alternatives considered

Instagram hashtag search (30 hashtags a week, needs a business account and a Page); third-party
scrapers (against Meta's terms, and the plan uses official APIs only).
