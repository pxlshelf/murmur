// TST-100 for Bluesky: the adapter against a local server that plays recorded responses.
// Never the live API. The recorded responses and how they were made are in the fixtures folder.
import {readFileSync} from 'node:fs';
import {createServer, type ServerResponse, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterEach, describe, expect, it} from 'vitest';
import {createBlueskyAdapter} from '../../../core/adapters/bluesky/adapter';
import type {RateBudget, RawPayload} from '../../../core/adapters/types';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const SINCE = new Date('2026-12-26T00:00:00Z');
const never = new AbortController().signal;
const budget = (n: number): RateBudget => ({take: () => n-- > 0});
const LIVE = 'at://did:plc:mhgj2q4x5slrlnrfdggysegf/app.bsky.feed.post/3n5n4pg3rqi2a';
const GONE = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3zzzzzzzzzzzz';

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

async function serve(handler: (url: URL, res: ServerResponse) => void) {
  const seen: URL[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fixture');
    seen.push(url);
    handler(url, res);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return {bsky: createBlueskyAdapter({baseUrl: base, timeoutMs: 300, baseDelayMs: 1}), seen};
}

const json = (res: ServerResponse, body: string, status = 200) =>
  res.writeHead(status, {'content-type': 'application/json'}).end(body);

describe('Bluesky adapter (TST-100)', () => {
  it('success: pages back with until, normalised to posts', async () => {
    const {bsky, seen} = await serve((u, res) => json(res, fixture(u.searchParams.has('until') ? 'search-empty.json' : 'search-page.json')));
    const r = await bsky.search({terms: ['supabase']}, SINCE, budget(10), never);

    expect(seen).toHaveLength(2);
    expect(seen[0].pathname).toBe('/app.bsky.feed.searchPosts');
    expect(Object.fromEntries(seen[0].searchParams)).toEqual({q: 'supabase', sort: 'latest', limit: '100', since: '2026-12-26T00:00:00.000Z'});
    expect(seen[1].searchParams.get('until')).toBe('2026-12-27T05:26:27.873Z'); // the oldest post of page 1
    expect(seen.some((u) => u.searchParams.has('cursor'))).toBe(false); // refused without an account
    expect(r.cursor).toBe('2026-12-27T07:40:11.102Z'); // the newest post
    const posts = r.payloads.flatMap((p) => bsky.normalise(p));
    expect(posts).toHaveLength(3);
    expect(posts[0]).toEqual({
      externalId: LIVE,
      canonicalUrl: 'https://bsky.app/profile/did:plc:mhgj2q4x5slrlnrfdggysegf/post/3n5n4pg3rqi2a',
      authorHandle: 'remotearmy.bsky.social', title: null, body: expect.stringContaining('Supabase'),
      publishedAt: '2026-12-27T07:40:11.102Z', language: 'en', engagement: {likes: 1, comments: 0, shares: 0},
    });
  });

  it('a phrase is searched as a phrase; terms run in turn', async () => {
    const {bsky, seen} = await serve((_u, res) => json(res, fixture('search-empty.json')));
    await bsky.search({terms: ['row level security', 'neon']}, SINCE, budget(10), never);
    expect(seen.map((u) => u.searchParams.get('q'))).toEqual(['"row level security"', 'neon']);
  });

  it('stops at the budget, with no cursor', async () => {
    const {bsky, seen} = await serve((_u, res) => json(res, fixture('search-page.json')));
    const r = await bsky.search({terms: ['supabase', 'neon']}, SINCE, budget(1), never);
    expect(seen).toHaveLength(1);
    expect(r.payloads).toHaveLength(1);
    expect(r.cursor).toBeUndefined();
  });

  it('a page that repeats only its oldest post ends the term', async () => {
    const {bsky, seen} = await serve((_u, res) => json(res, fixture('search-page.json')));
    await bsky.search({terms: ['supabase']}, SINCE, budget(10), never);
    expect(seen).toHaveLength(2); // the second page gives the same oldest time, so no third
  });

  it('429 is a rate limit, not an error', async () => {
    const {bsky} = await serve((_u, res) => res.writeHead(429, {'retry-after': '120'}).end());
    const r = await bsky.search({terms: ['supabase']}, SINCE, budget(10), never);
    expect(r).toEqual({payloads: [], rateLimit: {retryAfterS: 120}});
  });

  it('403 and a changed shape fail loudly', async () => {
    const forbidden = await serve((_u, res) => res.writeHead(403).end());
    await expect(forbidden.bsky.search({terms: ['x']}, SINCE, budget(10), never)).rejects.toThrow('answered 403');
    const changed = await serve((_u, res) => json(res, '{"feed": []}'));
    await expect(changed.bsky.search({terms: ['x']}, SINCE, budget(10), never)).rejects.toThrow('shape changed');
    const raw: RawPayload = {source: 'bluesky', requestKey: 'k', fetchedAt: '', payload: {posts: [{uri: 'nope'}]}};
    expect(() => forbidden.bsky.normalise(raw)).toThrow('shape changed');
  });

  it('engagement and deletions: getPosts, missing means gone', async () => {
    const {bsky, seen} = await serve((_u, res) => json(res, fixture('get-posts.json')));
    const e = await bsky.refreshEngagement([LIVE, GONE], never);
    expect(seen[0].pathname).toBe('/app.bsky.feed.getPosts');
    expect(seen[0].searchParams.getAll('uris')).toEqual([LIVE, GONE]);
    expect(bsky.normalise(e.payloads[0]).map((p) => p.externalId)).toEqual([LIVE]);
    expect(await bsky.checkDeleted([LIVE, GONE], never)).toEqual({deleted: [GONE]});
    await expect(bsky.checkDeleted(['https://bsky.app/x'], never)).rejects.toThrow('not a post URI');
  });
});
