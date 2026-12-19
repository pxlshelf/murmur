# HN fixtures

Real responses recorded from the live APIs on 2026-12-19. Tests play them from a local server and
never call the live APIs.

| File | Recorded from | Changes made |
|---|---|---|
| `search-page.json` | Algolia `search_by_date?query=supabase&tags=(story,comment)` | Kept 3 of 20 hits (a comment, a Show HN with text, a link story) and added one Ask HN hit from `search_by_date?tags=ask_hn`. Removed `_highlightResult` and set `nbHits` to 4 |
| `search-empty.json` | Algolia `search_by_date` for a word that matches nothing | None |
| `engagement.json` | Algolia `search?filters=objectID:50943180 OR objectID:50964558` | Removed `_highlightResult` |
| `item-live.json` | Firebase `item/50943180.json` | None |
| `item-dead.json` | Firebase `item/50963722.json` | None |

429, 5xx, timeout, non-JSON and changed-shape answers are made up in the test file: none was
seen live.

To record again, fetch the same URLs with `curl -m 15` and keep the same hits, so the expected
values in `hn.test.ts` still hold.
