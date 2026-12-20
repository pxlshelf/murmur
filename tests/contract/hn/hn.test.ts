// TST-100 for Hacker News: the adapter against a local server that plays recorded responses.
// Never the live API. The recorded responses and how they were made are in the fixtures folder.
import {readFileSync} from 'node:fs';
import {createServer, type IncomingMessage, type ServerResponse, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterEach, describe, expect, it} from 'vitest';
import {createHnAdapter} from '../../../core/adapters/hn/adapter';
import type {RateBudget, RawPayload} from '../../../core/adapters/types';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const SINCE = new Date('2026-12-15T00:00:00Z');
const never = new AbortController().signal;
const budget = (n: number): RateBudget => ({take: () => n-- > 0});

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

/** A fixture server; returns the adapter pointed at it and the request URLs it saw. */
async function serve(handler: (url: URL, res: ServerResponse, req: IncomingMessage) => void) {
  const seen: URL[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fixture');
    seen.push(url);
    handler(url, res, req);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const hn = createHnAdapter({algoliaUrl: base, firebaseUrl: base, timeoutMs: 300, baseDelayMs: 1});
  return {hn, seen};
}

const json = (res: ServerResponse, body: string, status = 200) =>
  res.writeHead(status, {'content-type': 'application/json'}).end(body);

describe('HN adapter (TST-100)', () => {
  it('success: one request per term, normalised to posts and comments', async () => {
    const {hn, seen} = await serve((_u, res) => json(res, fixture('search-page.json')));
    const r = await hn.search({terms: ['supabase']}, SINCE, budget(10), never);

    expect(seen).toHaveLength(1);
    expect(seen[0].pathname).toBe('/search_by_date');
    expect(Object.fromEntries(seen[0].searchParams)).toMatchObject({
      query: 'supabase', tags: '(story,comment)', numericFilters: 'created_at_i>=1797292800', page: '0',
    });
    expect(r.payloads).toHaveLength(1);
    expect(r.cursor).toBe('2026-12-19T15:53:36.000Z'); // the newest hit
    const posts = hn.normalise(r.payloads[0]);
    expect(posts.map((p) => p.externalId)).toEqual(['50964558', '50943180', '50926763', '50966256']);

    const [comment, showHn, link, askHn] = posts;
    expect(comment).toMatchObject({
      canonicalUrl: 'https://news.ycombinator.com/item?id=50964558', title: null, authorHandle: 'rahulvarghese',
      publishedAt: '2026-12-19T12:59:07.000Z', language: null, engagement: {},
    });
    expect(comment.body).toContain('no server to manage for the panel.\n\nhttps://freeploy.io');
    expect(comment.body).not.toMatch(/<|&#x/);
    expect(showHn).toMatchObject({canonicalUrl: 'https://wordgap.app/', engagement: {likes: 1, comments: 2}});
    expect(showHn.body).toContain("couldn't find");
    expect(link).toMatchObject({body: null, title: 'Five curl requests that show whether your Supabase tables are open'});
    expect(askHn).toMatchObject({canonicalUrl: 'https://news.ycombinator.com/item?id=50966256', body: 'I am losing my goddamn mind over here'});
  });

  it('empty: no posts, and the cursor stays at since', async () => {
    const {hn} = await serve((_u, res) => json(res, fixture('search-empty.json')));
    const r = await hn.search({terms: ['zzqqxxnotaword123']}, SINCE, budget(10), never);
    expect(hn.normalise(r.payloads[0])).toEqual([]);
    expect(r.cursor).toBe(SINCE.toISOString());
  });

  it('pages until nbPages, and stops at the rate budget without a cursor', async () => {
    const twoPages = fixture('search-page.json').replace('"nbPages": 1', '"nbPages": 2');
    const {hn, seen} = await serve((_u, res) => json(res, twoPages));
    expect((await hn.search({terms: ['a']}, SINCE, budget(10), never)).payloads).toHaveLength(2);
    expect(seen.map((u) => u.searchParams.get('page'))).toEqual(['0', '1']);

    const stopped = await hn.search({terms: ['a', 'b']}, SINCE, budget(1), never);
    expect(stopped.payloads).toHaveLength(1);
    expect(stopped.cursor).toBeUndefined();
  });

  it('429 with Retry-After: keeps what it has and reports the wait', async () => {
    const {hn} = await serve((_u, res) => res.writeHead(429, {'retry-after': '120'}).end());
    expect(await hn.search({terms: ['a']}, SINCE, budget(10), never)).toEqual({payloads: [], rateLimit: {retryAfterS: 120}});
  });

  it('5xx: retries, then fails', async () => {
    const {hn, seen} = await serve((_u, res) => res.writeHead(503).end());
    await expect(hn.search({terms: ['a']}, SINCE, budget(10), never)).rejects.toThrow('answered 503');
    expect(seen).toHaveLength(3);
  });

  it('timeout: a hung server fails within the timeout', async () => {
    const {hn} = await serve(() => {});
    await expect(hn.search({terms: ['a']}, SINCE, budget(10), never)).rejects.toMatchObject({name: 'TimeoutError'});
  });

  it('malformed: a body that is not JSON fails', async () => {
    const {hn} = await serve((_u, res) => res.writeHead(200).end('<html>maintenance</html>'));
    await expect(hn.search({terms: ['a']}, SINCE, budget(10), never)).rejects.toThrow('not JSON');
  });

  it('shape change: fails loudly in search and in normalise', async () => {
    const {hn} = await serve((_u, res) => json(res, '{"results":[]}'));
    await expect(hn.search({terms: ['a']}, SINCE, budget(10), never)).rejects.toThrow('shape changed');

    const raw: RawPayload = {source: 'hn', requestKey: 'k', fetchedAt: '', payload: {nbPages: 1, hits: [{objectID: '1'}]}};
    expect(() => hn.normalise(raw)).toThrow('hit shape changed');
  });

  it('refreshEngagement: one filtered request, points and comment counts', async () => {
    const {hn, seen} = await serve((_u, res) => json(res, fixture('engagement.json')));
    const r = await hn.refreshEngagement(['50943180', '50964558'], never);
    expect(seen[0].pathname).toBe('/search');
    expect(seen[0].searchParams.get('filters')).toBe('objectID:50943180 OR objectID:50964558');
    expect(hn.normalise(r.payloads[0]).map((p) => p.engagement)).toEqual([{likes: 1, comments: 2}, {}]);
  });

  it('checkDeleted: dead and missing items count as deleted, live ones do not', async () => {
    const items: Record<string, string> = {
      '/item/50943180.json': fixture('item-live.json'), '/item/50963722.json': fixture('item-dead.json'),
      '/item/1.json': 'null',
    };
    const {hn} = await serve((u, res) => json(res, items[u.pathname]));
    expect(await hn.checkDeleted(['50943180', '50963722', '1'], never)).toEqual({deleted: ['50963722', '1']});
  });

  it('refuses an id that is not a number, before any request', async () => {
    const {hn, seen} = await serve((_u, res) => json(res, 'null'));
    await expect(hn.checkDeleted(['1 OR x'], never)).rejects.toThrow('not an item id');
    expect(seen).toHaveLength(0);
  });
});
