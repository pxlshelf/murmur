# RSS fixtures

Real feeds recorded on 2026-12-19. Tests play them from a local server and never fetch live
feeds.

| File | Recorded from | Changes made |
|---|---|---|
| `rss2.xml` | `https://supabase.com/rss.xml` (RSS 2.0) | Kept the first 2 of 460 items |
| `atom.xml` | `https://github.com/supabase/supabase/releases.atom` (Atom) | Kept the first 2 of 10 entries |
| `google-news.xml` | `https://news.google.com/rss/search?q=supabase OR "row level security"&hl=en-US&gl=US&ceid=US:en` | Kept the first 2 of 100 items |

The 304, 429, 5xx, timeout, not-a-feed, empty and hostile-item cases are made up in the test
file. A real 304 was seen live from the first two feeds; Google News sent no ETag or
Last-Modified, so it never answers 304.

To record again, fetch the same URLs with `curl -m 20` and keep the first items, then update the
expected values in `rss.test.ts`.
