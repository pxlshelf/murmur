# Bluesky fixtures

Real responses recorded from `https://api.bsky.app/xrpc/` (no account) on 2026-12-27. Tests play
them from a local server and never call the live API.

| File | Recorded from | Changes made |
|---|---|---|
| `search-page.json` | `app.bsky.feed.searchPosts?q=supabase&sort=latest&limit=100&since=2026-12-26T00:00:00Z` | Kept the newest 3 of 39 posts; set `hitsTotal` to 3 |
| `search-empty.json` | `app.bsky.feed.searchPosts` for a word that matches nothing | None |
| `get-posts.json` | `app.bsky.feed.getPosts` with the first post's URI and a made-up URI | None: the made-up one is left out, as a deleted post is |

429, 403 and changed-shape answers are made up in the test file. A 403 was seen live for any
search that sends `cursor` without an account.

To record again, fetch the same URLs with `curl -m 15` and keep the same 3 posts, so the expected
values in `bluesky.test.ts` still hold.
