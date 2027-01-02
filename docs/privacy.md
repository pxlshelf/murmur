# Privacy

What data Murmur holds, why, for how long, and with whom. **This document does not claim
compliance with GDPR or any law.** The official GDPR text (EUR-Lex) and the ICO's
legitimate-interests guidance could not be fetched on 2026-12-14 (empty response and HTTP 403), so
every legal point below is UNVERIFIED and needs review by a qualified person before the Phase 4
beta ([roadmap.md](roadmap.md#phase-4-beta)).

## Data inventory

| Data | Purpose | Source | Retention | Processors |
|---|---|---|---|---|
| Account: email, auth identifiers | Sign-in, invites, alerts | The user | Until account deletion | Supabase (hosting, Auth), Resend (emails) |
| Workspace data: Topics, settings, feedback, alert channels | The service | The user | Until deletion | Supabase |
| Slack webhook URLs (encrypted) | Sending alerts | The user | Until removed | Supabase, Slack |
| Public posts: text, title, link, published time | Ranking, inbox | Public sources (HN, RSS, Bluesky, Threads; YouTube and Reddit later) | 90 days; YouTube 30 days | Supabase; post text and title to Anthropic for labels and explanations |
| Author handles of public posts | Context in the inbox; dedupe | Public sources | With the post (`[OPEN] OD-08`) | Supabase |
| Engagement counts | Reach and Speed | Public sources | With the post | Supabase |
| Raw source payloads | Replay and debugging | Public sources | 7 days (OD-15) | Supabase |
| Posts no Topic matched | Match preview | Public sources | 7 days (T-042) | Supabase |
| Scores, labels, explanations | Inbox, R9 | Derived | With the post | Supabase |
| Aggregates (themes, weekly counts) | Trends, insights | Derived | 2 years | Supabase |
| Product events (no post text, no emails) | Product metrics | Server-side | 2 years | Supabase |
| Server logs | Operations | Server | Per provider retention | Supabase, Vercel |

Never collected: DMs, private profiles, anything behind a login the poster didn't make public.
Never sold; never shared raw (PROPOSED promises from the pitch, adopted here as requirements:
NFR-012).

## Obligations to check (UNVERIFIED: legal review required)

| Topic | What to resolve before the beta |
|---|---|
| Whether public posts with author handles are personal data | Assume yes and design for it (minimise, expire, delete on request). |
| Lawful basis for processing third parties' public posts | Likely legitimate interests, which would need a documented balancing assessment. Confirm. |
| Telling the people whose posts are processed | Article 14 duties and any "disproportionate effort" exemption: confirm, and publish a notice explaining Murmur's processing of public posts. |
| Erasure requests from post authors | Provide a contact route; delete their posts' data on request (deletion job). |
| Processors | Data processing terms with Supabase, Anthropic, Resend, Vercel; list them in the privacy notice. |
| Transfers outside the EU/UK | Where each processor stores data; Supabase region chosen at project creation (record it in T-005). |
| Platform terms | YouTube's 30-day storage and deletion rules ([integrations.md](integrations.md#youtube-data-api-v3-phase-4)); Reddit's terms if approved; Google's terms for Google News RSS. |

## Consent

- Workspace users accept terms and the privacy notice at sign-up (Phase 4 beta onward).
- **Shared learning** (benchmarks and smart starts from totals of 10+ teams, PROPOSED): only
  with an explicit consent screen and opt-out, Phase 6. Not built before then.

## AI processing

- Only post text, title and the Topic's words go to the Claude API: no emails, names of
  workspace users or settings.
- Anthropic: prompts and outputs "not retained by default" for the models Murmur uses; Batch API
  data kept 29 days; not used for training without express permission
  ([integrations.md](integrations.md#claude-api)).

## Deletion and export

- Export: JSON and CSV of a workspace (REQ-070).
- Deletion: a verified job with an audit trail (REQ-071, [data-model.md](data-model.md#deletion)).
- Source deletions propagate within 24 h of detection (REQ-072).
- Backups keep deleted data until they expire (7 days on Supabase Pro). The privacy notice says
  so.

## Before the Phase 4 beta

- A privacy notice and beta terms, reviewed by a qualified person.
- The checks in the table above resolved and recorded here.
- A contact address for privacy requests: pxlshelf@gmail.com (founder, 2026-12-31; closes OD-09).

## Public notice (T-047)

`/privacy` is the public notice, open without signing in, written from this page. It names Pixel
Shelf as the operator (founder, 2026-12-31), the retention above, the processors, and how to ask
for deletion (`/privacy#deletion`, also the data deletion URL for Meta). It makes no compliance
claim and is not yet reviewed by a qualified person. Change it when this page changes.

**Meta callbacks (T-049).** `POST /api/meta/uninstall` and `POST /api/meta/delete` take Meta's
`signed_request`, check it with `THREADS_APP_SECRET` (Vercel env var) and refuse anything unsigned.
Murmur holds no Threads user accounts or tokens, so neither deletes anything: uninstall answers
200, delete answers `{url: /privacy#deletion, confirmation_code}` (the same code for the same
user). If Murmur ever stores Threads user data, these routes must delete it.
