# Threads fixtures

**Not recorded.** Murmur has no Threads access yet, so these follow the example response in
Meta's keyword search docs (https://developers.facebook.com/docs/threads/keyword-search, read
2026-12-28): `data` holding `id`, `text`, `media_type`, `permalink`, `timestamp` (ISO 8601 with
`+0000`), `username`, `is_reply`, `is_quote_post`. The ids, names and text are made up.

- `search-page.json`: three posts. The second has no `permalink` (Meta leaves it out for
  copyrighted or flagged media) but has a `shortcode`; the third has neither, so it has no link.
- `search-empty.json`: no posts.

Replace them with recorded responses once a token exists (TST-100), and fix the adapter if the
real shape differs.
