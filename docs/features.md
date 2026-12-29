# Features

Each feature groups requirements from [prd.md](prd.md) and names its states, edge cases,
permissions and status. Visual patterns for each state: [design-system.md](design-system.md#ui-states-every-screen).
Flows: [user-flows.md](user-flows.md). Status for all features today: **Not started**.

## Traceability

| Feature | Requirements | Phase | Tests |
|---|---|---|---|
| FEAT-001 Accounts and workspaces | REQ-001, REQ-002, REQ-003, REQ-004, REQ-114, NFR-001, NFR-011 | 1 | TST-010, TST-150, TST-197 |
| FEAT-002 App shell and theme | REQ-074, NFR-010 | 1 | TST-130, TST-140, TST-200 |
| FEAT-003 Topic management | REQ-010, REQ-012, REQ-013 | 3 (minimal seed in 2) | TST-198 |
| FEAT-004 Listening engine | REQ-020, REQ-021, REQ-025, REQ-026, REQ-027, REQ-028, NFR-012, NFR-013 | 2 | TST-100, TST-190–193, TST-195 |
| FEAT-005 More sources | REQ-022, REQ-023, REQ-024 | 4 | TST-100 |
| FEAT-006 Scoring | REQ-029, REQ-030, REQ-031, REQ-035, NFR-009 | 3 | TST-090, TST-196 |
| FEAT-007 AI labels and explanations | REQ-032, REQ-033 | 3 | TST-061, TST-120, TST-160 |
| FEAT-008 Client hunting | REQ-034 | 3 | TST-120, TST-196 |
| FEAT-009 Inbox and post detail | REQ-040, REQ-041, REQ-042, REQ-044, NFR-006 | 3 (degraded alert in 2) | TST-060, TST-130 |
| FEAT-010 Feedback and learning | REQ-043, REQ-060 | 3 (feedback), 4 (learning) | TST-180 |
| FEAT-011 Alerts and digest | REQ-011, REQ-050, REQ-051, REQ-052, REQ-053, NFR-005 | 4 | TST-050 |
| FEAT-012 Insights and trends | REQ-054, REQ-055 | 4 | TST-199 |
| FEAT-013 Source health and status | REQ-045, REQ-110, REQ-111, NFR-003, NFR-004 | 2 | TST-030, TST-040 |
| FEAT-014 Operations tooling | REQ-112, REQ-115, NFR-015 | 1–2 | TST-192, TST-194 |
| FEAT-015 Spend caps | REQ-113, NFR-008, NFR-016 | 3 | TST-080 |
| FEAT-016 Data rights | REQ-070, REQ-071, REQ-072, REQ-073, NFR-002 | 2 (retention), 4 | TST-020, TST-170, TST-201, TST-202 |
| FEAT-017 Commercial readiness | REQ-080, REQ-081, REQ-082, NFR-007, NFR-014 | 5 | TST-070, TST-071 |
| FEAT-018 Add-on sources and growth | REQ-090, REQ-091, REQ-092 | 6 | TBD in Phase 6 |
| FEAT-019 Publishing | REQ-100, REQ-101, REQ-102, REQ-103, REQ-104, REQ-105 | 7 | TBD in Phase 7 |

## Permissions

| Action | Owner | Member | Operator (service) |
|---|---|---|---|
| View inbox, posts, Topics, insights | Yes | Yes | Yes (support only, logged) |
| Create and edit Topics, alert settings, feedback | Yes | Yes | No |
| Delete a Topic | Yes | Yes (`[OPEN] OD-17`) | No |
| Invite, remove members, change roles | Yes | No | No |
| Connect or disconnect alert channels | Yes | Yes | No |
| Export workspace data | Yes | No | No |
| Delete the workspace | Yes (typed confirmation) | No | No |
| Delete own account | Yes (if another owner remains, or with the workspace) | Yes | No |
| Replay dead letters, flip flags | No | No | Yes (logged in `audit_log`) |

## FEAT-001 Accounts and workspaces

- **States:** signed out; sign-in link sent; signed in; invite pending; invite expired; removed
  from workspace (next request redirects to the workspace picker).
- **Edge cases:** invite to an email that already has an account (joins on accept); accept with a
  different signed-in email (refused, says which email the invite was for); the last owner leaves
  (refused); user with zero workspaces (offered to create one); sign-in email undelivered (resend
  after 60 s; the cause shows if Auth returns one).
- **Errors:** Auth outage → error state with retry; the rest of a signed-in session keeps working.

## FEAT-002 App shell and theme

- Quartz page shell: sidebar (Topics, Inbox, Insights, Sources, Settings), top bar with
  breadcrumb, list-and-detail inbox.
- **States:** theme `system`, `light`, `dark`; sidebar collapsed under 768 px.
- **Edge cases:** system theme changes while the app is open (follows when set to `system`);
  cookie missing (treated as `system`); no-JS first paint (server renders the cookie's theme).

## FEAT-003 Topic management

- Topic form: kind, name, keywords, excludes, competitors, sources (and RSS feeds).
- **States:** empty (no Topics: "Create your first Topic"), editing, saving, saved, validation
  error per field, delete confirmation.
- **Edge cases:** duplicate keywords (deduped, case-insensitive); a keyword that equals an exclude
  (refused); a very broad keyword (warn after the first day if > 1,000 matches: PROPOSED); an RSS
  URL that isn't a feed (field error with the fetch result); a deleted Topic's alerts already in
  the outbox (send is skipped if the Topic is deleted).
- **Degraded:** a selected source is down → the form still saves; the Sources status says so.
- **Edit (T-036):** each Topic's row menu → Edit, the same form and checks. New terms apply to
  posts collected from then on; its matched posts are checked again within 5 minutes: those that
  no longer fit leave the inbox, the rest are re-scored. Posts already collected aren't searched
  again for new keywords.
- **Built so far (T-029):** `/topics` (account menu → Topics): list, create, delete (soft, with a
  confirm). Every Topic collects from Hacker News. Keywords, excludes and competitors are typed
  with commas between them.
- **Built (T-038, REQ-013):** the Topic form has "Collect from Hacker News" and "RSS feeds" (up to 10
  URLs, commas between them). Each new feed is fetched once before saving; a feed that fails says
  why (not a feed, no such site, a private address, the site's answer). A Topic needs at least one
  source. A feed taken off is switched off, not deleted. The table shows each Topic's sources. Not
  built: a Google News choice in the form.
- **Built (T-041, REQ-012 first part):** "Preview matches" in the Topic form tries the typed keywords,
  exclude words and competitors on the last 7 days of posts the workspace may see (all its feeds'
  posts, matched or not, and its Topics' matches; newest 1,000), with the gate itself, and shows the
  count and 5 example titles. Saves nothing. Hacker News is searched per keyword, so a new keyword's
  Hacker News posts can't be previewed. Not built: keyword suggestions, a setup wizard, the
  setup-time measure.
- **Built (T-043):** the Topics page lists each of the workspace's own RSS feeds with how many posts it
  put in the inbox in the last 7 days and how many reached Review or Act now, so a noisy feed is easy
  to spot and drop. A post two feeds share counts for the one that fetched it first. Counts only: no
  history or charts.

## FEAT-004 Listening engine

- Collect, normalise, dedupe, stories, gate (no UI of its own; feeds the inbox and source health).
- **Edge cases:** the same link from two sources (one post, both sources noted); edited posts
  (newest version wins; old text not kept); posts older than the Topic (skipped on first collect,
  beyond 24 h: PROPOSED); non-English posts (kept; language stored; labelled by the AI as is);
  empty or link-only posts (gate on title only).
- **Failure paths:** every one in [architecture.md](architecture.md#failure-modes) for collect,
  normalise, dedupe and gate.

## FEAT-005 More sources

- YouTube (quota-bound), Bluesky, Reddit (only if approved).
- **Edge cases:** YouTube quota exhausted (breaker opens until the Pacific-midnight reset);
  YouTube 30-day storage limit (retention override); Bluesky search requiring an account
  (service account only); Reddit approval missing (the source isn't shown at all).
- **Built (T-044, Bluesky, pulled forward by the founder on 2026-12-27):** "Collect from Bluesky" in
  the Topic form (on by default for new Topics). Each keyword is searched hourly with Bluesky's public
  search, no account; posts are matched by the same gate. Not built yet: Bluesky engagement refresh
  and re-scoring in the first 24 hours (REQ-029 is HN only), deletion checks.

- **Built (T-046, Threads, founder 2026-12-28, ADR-029):** "Collect from Threads" in the Topic form, off by
  default. Meta's keyword search, newest first, per keyword. Needs the founder's Threads token in
  `THREADS_ACCESS_TOKEN`; until Meta approves keyword search it finds only the token owner's posts.
  No engagement counts, so Reach and Speed are not available.

## FEAT-006 Scoring

- **States per topic post:** matched, labelling, scored (`rules_only` or labelled), done; FYI is
  out of the inbox.
- **Edge cases:** missing signals (renormalised; breakdown says "Not available"); a source with
  fewer than 200 posts in its baseline (Reach and Speed not available); re-score changes the
  bucket (inbox reorders; no second alert); scoring version change (new rows; history kept).

## FEAT-007 AI labels and explanations

- **States:** queued for labels; labelled; `rules_only` ("Not explained") with reason; explaining
  (Act now); explained.
- **Edge cases:** batch partially fails (per-request results); label arrives after the deadline
  (stored; next re-score uses it); post text in another language (labels still in the schema's
  enums); injection attempts (TST-160).
- **Built (T-045, REQ-032 labels, ADR-028):** the `label` job sends scored matches to Claude Haiku 5.5 by
  Batch, best rules score first, while today's caps allow ($0.10 a Topic, $1 a workspace, PROPOSED).
  A good label re-scores the post: intent and sentiment come from it, and the post page says what the
  label said. Until then, or when a label fails, the post page says "Not explained: scored by rules
  only". Not built yet: explanations (REQ-033), the degraded alert, the cap notice in the Topic header.
  Needs the founder's Claude API key in Supabase secrets; without it nothing is labelled.
- **Degraded:** AI failing above 20% → inbox alert "Explanations paused. Posts are ranked by rules
  until the AI service recovers."

## FEAT-008 Client hunting

- Weights per [prd.md](prd.md#weights); a drafted opening line on Act now leads ("Copy opening");
  the community's self-promotion rules where known (source: the community's own rules page,
  stored per community; PROPOSED).
- **Edge cases:** rules unknown ("No rules found for this community. Check before posting.");
  thread already has many replies (Speed falls via the reply factor).
- **Never:** post, reply or DM on the user's behalf.

## FEAT-009 Inbox and post detail

- **Built (T-040):** a Topic picker (All Topics or one) and a switch between "Act now and Review"
  and "FYI", each with its count for the picked Topic; 50 posts a page with page links. The filters
  are in the address (`?topic=…&view=fyi&page=2`), so a view can be bookmarked; an unknown Topic
  goes back to the plain inbox. FYI moved from a list below the inbox to behind its switch (it is
  still counted, REQ-040). Not built yet: search, source, intent and date filters (REQ-041), the
  docked detail sheet.
- **Built so far (T-035):** Useful and Not useful buttons on the post page; your current vote shows
  pressed and the latest one wins. No confirmation note yet: weight learning (Phase 4) is what
  would make "posts like this will rank higher" true.
- **Built before (T-034):** each inbox row opens the post's page: its score, bucket, Topic, text,
  a link to the original, and "Why this score": one plain sentence and the points per signal, with
  left-out signals named (`explain()` in `core/domain/score.ts`).
- **Built before (T-033):** scores are refreshed hourly in a post's first 24 hours, and FYI posts
  are listed below the inbox (newest 50 by score; founder, 2026-12-25, while scores are rules only).
- **Built before (T-032):** the inbox shows Act now, then Review, by score (rules only), with
  the score and bucket on each row; FYI posts stay out. Before that (T-030) it listed the newest
  matches. Each row: the post (title, or the start of a comment, as plain text, linking to the original),
  its Topic, source and published time in UTC. Deleted Topics' posts are left out. No filters,
  paging, detail sheet or "Not explained" mark yet.
- Inbox: Topic picker, bucket segmented control with counts, filter bar (search, source, intent,
  date), table of posts, docked detail sheet.
- **States:**
  - Loading: skeleton rows (max 8).
  - Empty, new Topic: "No posts yet for <Topic>. The first collection runs within an hour."
  - Empty bucket: "No Act now posts today. Review has 12."
  - No results: the query in a code tag; Clear all.
  - Error: failed load with retry and a reference ID.
  - Degraded: one page alert listing down sources and AI state, data still shown.
  - Success: ranked rows; the selected row opens in the sheet.
- **Detail:** post text (plain), link to the source, score and bucket, intent badge, signal
  breakdown, why and next step (Act now) or "Not explained", feedback buttons, story siblings.
- **Edge cases:** post deleted at source while open (detail says "Removed at the source" and hides
  text); very long text (truncated with "Show full text"); a post in two Topics (shown per Topic
  with that Topic's score).

## FEAT-010 Feedback and learning

- Mark useful or not useful; a note confirms ("Posts like this will rank a little higher for
  <Topic>"). Learning runs daily ([prd.md](prd.md#weight-learning)).
- **Edge cases:** the user changes their vote (latest wins); two members disagree (both count);
  feedback on a `rules_only` score (counts, tied to that score); revert weights (Topic settings →
  weight history → Restore).

## FEAT-011 Alerts and digest

- Channels: email (to members' addresses) and Slack (incoming webhook URL). Per-Topic switches.
- **States per channel:** connected, disconnected (with cause and a Reconnect action), sending
  paused (Resend daily cap: "Email alerts are delayed until tomorrow").
- **Edge cases:** a Topic deleted with alerts pending (skipped); a member removed (no more emails
  to them); a webhook URL pasted wrong (test message on save; error shown).

## FEAT-012 Insights and trends

- Weekly insights per Topic; niche trends labelled Rising, Hot or Cooling.
- **States:** not enough data ("Insights start after the first full week"); generating; ready;
  failed (retry, previous week still shown).

## FEAT-013 Source health and status

- Users: a Sources page with each source's state and last successful collection.
- Operators: breaker, errors, rate budget, freshness p95, canary status.
- **Edge cases:** a source disabled by flag ("Paused"), never-run sources ("Not started").

## FEAT-014 Operations tooling

- Dead-letter list with replay; feature flags; run history from `job_runs`. Operator-only, behind
  a server-side check of an operator allowlist (env var `OPERATOR_USER_IDS`).

## FEAT-015 Spend caps

- Per Topic and per workspace per day. The Topic header shows "AI paused for today: daily limit
  reached" (warn) when hit.

## FEAT-016 Data rights

- Export (JSON and CSV, prepared as a job, then a download link valid 24 h); deletion (typed
  confirmation for a workspace); retention runs daily.
- **Edge cases:** export of a large workspace (paged job); deletion while jobs are running (Topic
  marked deleted first; jobs skip deleted Topics); backups still holding deleted data until expiry
  (stated in the privacy notice).

## FEAT-017 Commercial readiness

- Billing (`[OPEN] OD-05`, `[OPEN] OD-06`), onboarding, support (`[OPEN] OD-09`), production SLOs.

## FEAT-018 Add-on sources and growth (Phase 6)

- Defined when Phase 6 opens, with validation evidence first (D5).

## FEAT-019 Publishing (Phase 7)

- Defined when Phase 7 opens. Fixed rules now: official APIs only; explicit approval of every
  post; idempotent queue; never promise reach.
