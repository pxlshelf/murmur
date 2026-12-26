// TST-100 for RSS: the adapter against a local server that plays recorded feeds. Never live feeds.
// The recorded feeds and how they were made are in the fixtures folder.
import {readFileSync} from 'node:fs';
import {createServer, type IncomingMessage, type ServerResponse, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterEach, describe, expect, it} from 'vitest';
import {createRssAdapter, feedUrl, googleNewsUrl, publicOnly} from '../../../core/adapters/rss/adapter';
import type {RateBudget, RawPayload} from '../../../core/adapters/types';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const never = new AbortController().signal;
const budget = (n: number): RateBudget => ({take: () => n-- > 0});
const SINCE = new Date(0);
// The fixture servers are on 127.0.0.1, so these tests let every address through; publicOnly is tested below.
const rss = createRssAdapter({guard: async () => {}, timeoutMs: 300, baseDelayMs: 1});
const raw = (payload: string, requestKey = 'https://example.com/feed.xml'): RawPayload =>
  ({source: 'rss', requestKey, fetchedAt: '2026-12-19T10:00:00.000Z', payload});

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

/** A fixture server; returns its URL and the requests it saw. */
async function serve(handler: (res: ServerResponse, req: IncomingMessage) => void) {
  const seen: IncomingMessage[] = [];
  const server = createServer((req, res) => {
    seen.push(req);
    handler(res, req);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/feed.xml`, seen};
}

const xml = (res: ServerResponse, body: string, headers: Record<string, string> = {}) =>
  res.writeHead(200, {'content-type': 'application/xml', ...headers}).end(body);

describe('RSS adapter (TST-100)', () => {
  it('RSS 2.0 success: one request, validators returned, items normalised', async () => {
    const {url, seen} = await serve((res) => xml(res, fixture('rss2.xml'), {etag: '"v1"', 'last-modified': 'Sat, 19 Dec 2026 03:16:34 GMT'}));
    const r = await rss.search({terms: [], feed: {url}}, SINCE, budget(5), never);

    expect(seen).toHaveLength(1);
    expect(seen[0].headers['user-agent']).toBe('Murmur/0.1 (feed reader)');
    expect(seen[0].headers['if-none-match']).toBeUndefined();
    expect(r.validators).toEqual({etag: '"v1"', lastModified: 'Sat, 19 Dec 2026 03:16:34 GMT'});
    expect(r.cursor).toBeUndefined();

    const posts = rss.normalise(r.payloads[0]);
    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual({
      externalId: 'https://supabase.com/blog/supabase-mcp-now-supports-managed-authorization-in-chatgpt',
      canonicalUrl: 'https://supabase.com/blog/supabase-mcp-now-supports-managed-authorization-in-chatgpt',
      authorHandle: null,
      title: 'Supabase MCP now supports managed authorization in ChatGPT',
      body: 'Admins can enable automatic sign-in to Supabase for their teams in ChatGPT, using OpenAI or Okta. In beta on ChatGPT Business and Enterprise.',
      publishedAt: '2026-12-17T07:00:00.000Z',
      language: 'en',
      engagement: {},
    });
  });

  it('304: sends the stored ETag and Last-Modified, and gets no rows', async () => {
    const {url, seen} = await serve((res) => res.writeHead(304).end());
    const r = await rss.search({terms: [], feed: {url, etag: '"v1"', lastModified: 'Sat, 19 Dec 2026 03:16:34 GMT'}}, SINCE, budget(5), never);
    expect(seen[0].headers['if-none-match']).toBe('"v1"');
    expect(seen[0].headers['if-modified-since']).toBe('Sat, 19 Dec 2026 03:16:34 GMT');
    expect(r).toEqual({payloads: []});
  });

  it('Atom: alternate link, author name, updated date; full content is not stored', () => {
    const posts = rss.normalise(raw(fixture('atom.xml')));
    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatchObject({
      canonicalUrl: 'https://github.com/supabase/supabase/releases/tag/self-hosted%2Fv0.8.6',
      title: 'self-hosted/v0.8.6', authorHandle: 'aantti', body: null, publishedAt: '2026-11-30T15:49:05.000Z', language: 'en-US',
    });
  });

  it('Google News: publisher as author, description as plain text', () => {
    const [first] = rss.normalise(raw(fixture('google-news.xml')));
    expect(first.title).toBe('Neon vs Supabase: $0.106 CU-Hour vs $25 Pro Plan - shattered.io');
    expect(first.authorHandle).toBe('shattered.io');
    expect(first.language).toBe('en-US');
    expect(first.body).toBe('Neon vs Supabase: $0.106 CU-Hour vs $25 Pro Plan  shattered.io');
    expect(first.canonicalUrl).toMatch(/^https:\/\/news\.google\.com\/rss\/articles\//);
  });

  it('empty: a feed with no items gives no posts', () => {
    expect(rss.normalise(raw('<rss version="2.0"><channel><title>t</title></channel></rss>'))).toEqual([]);
  });

  it('hostile items: no javascript: links, relative links resolved, no date means first seen', () => {
    const feed = `<rss version="2.0"><channel>
      <item><title>bad</title><link>javascript:alert(1)</link></item>
      <item><title><![CDATA[<b>Big</b> &#99999999; news]]></title><link>/post/1</link></item>
    </channel></rss>`;
    expect(rss.normalise(raw(feed))).toEqual([{
      externalId: 'https://example.com/post/1', canonicalUrl: 'https://example.com/post/1', authorHandle: null,
      title: 'Big &#99999999; news', body: null, publishedAt: '2026-12-19T10:00:00.000Z', language: null, engagement: {},
    }]);
  });

  it('429 with Retry-After: no rows, and the wait is reported', async () => {
    const {url} = await serve((res) => res.writeHead(429, {'retry-after': '120'}).end());
    expect(await rss.search({terms: [], feed: {url}}, SINCE, budget(5), never)).toEqual({payloads: [], rateLimit: {retryAfterS: 120}});
  });

  it('5xx: retries, then fails', async () => {
    const {url, seen} = await serve((res) => res.writeHead(502).end());
    await expect(rss.search({terms: [], feed: {url}}, SINCE, budget(5), never)).rejects.toThrow('answered 502');
    expect(seen).toHaveLength(3);
  });

  it('timeout: a hung server fails within the timeout', async () => {
    const {url} = await serve(() => {});
    await expect(rss.search({terms: [], feed: {url}}, SINCE, budget(5), never)).rejects.toMatchObject({name: 'TimeoutError'});
  });

  it('malformed: a page that is not a feed fails', async () => {
    const {url} = await serve((res) => xml(res, '<html><body>Moved</body></html>'));
    await expect(rss.search({terms: [], feed: {url}}, SINCE, budget(5), never)).rejects.toThrow('not an RSS or Atom feed');
  });

  it('shape change: normalise refuses a payload that is not a feed', () => {
    expect(() => rss.normalise({...raw(''), payload: {items: []}})).toThrow('shape changed');
  });

  it('no request without budget or without a feed', async () => {
    const {url, seen} = await serve((res) => xml(res, fixture('rss2.xml')));
    expect(await rss.search({terms: [], feed: {url}}, SINCE, budget(0), never)).toEqual({payloads: []});
    await expect(rss.search({terms: ['a']}, SINCE, budget(5), never)).rejects.toThrow('no feed');
    expect(seen).toHaveLength(0);
  });
});

describe('feedUrl (topic_sources config is user input)', () => {
  it('takes an http(s) url, and Google News only while the flag is on', () => {
    expect(feedUrl({url: 'https://supabase.com/rss.xml'}, [], false)).toBe('https://supabase.com/rss.xml');
    expect(feedUrl({google_news: true}, ['supabase'], false)).toBeNull();
    expect(feedUrl({google_news: true}, ['supabase', 'row level security'], true)).toBe(googleNewsUrl(['supabase', 'row level security']));
    expect(googleNewsUrl(['supabase', 'row level security']))
      .toBe('https://news.google.com/rss/search?q=supabase+OR+%22row+level+security%22&hl=en-US&gl=US&ceid=US%3Aen');
  });

  it('refuses other schemes, missing urls and private addresses', () => {
    for (const config of [{url: 'javascript:alert(1)'}, {url: 'file:///etc/passwd'}, {}, null, ['x'], {url: 3}]) {
      expect(() => feedUrl(config, [], true)).toThrow('needs an http(s) url');
    }
    for (const host of ['localhost', '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '[::1]', 'db.internal']) {
      expect(() => feedUrl({url: `http://${host}/feed`}, [], true)).toThrow('private address');
    }
  });
});

describe('publicOnly and redirects (feed URLs come from people, REQ-013)', () => {
  const resolving = (addresses: string[]) => publicOnly(async () => addresses);

  it('refuses a name that resolves to a private address, or to nothing', async () => {
    for (const a of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', 'fd00::1']) {
      await expect(resolving(['93.184.216.34', a])(new URL('https://feeds.example.com/x'))).rejects.toThrow('private address');
    }
    await expect(resolving([])(new URL('https://feeds.example.com/x'))).rejects.toThrow('has no address');
    await expect(resolving(['93.184.216.34'])(new URL('http://192.168.1.1/feed'))).rejects.toThrow('private address');
  });

  it('lets a public name through without asking twice for an address literal', async () => {
    await expect(resolving(['93.184.216.34', '2606:2800:220:1::'])(new URL('https://feeds.example.com/x'))).resolves.toBeUndefined();
    let asked = false;
    await publicOnly(async () => { asked = true; return []; })(new URL('http://93.184.216.34/feed'));
    expect(asked).toBe(false);
  });

  it('follows a redirect, checking every hop, and keeps the URL it was given as the request key', async () => {
    const {url} = await serve((res, req) => (req.url === '/feed.xml' ? res.writeHead(301, {location: '/moved.xml'}).end() : xml(res, fixture('rss2.xml'))));
    const seen: string[] = [];
    const guarded = createRssAdapter({guard: async (u) => { seen.push(u.pathname); }, timeoutMs: 300, baseDelayMs: 1});
    const r = await guarded.search({terms: [], feed: {url}}, SINCE, budget(5), never);
    expect(seen).toEqual(['/feed.xml', '/moved.xml']);
    expect(r.payloads[0].requestKey).toBe(url);
  });

  it('stops when a hop is refused, and after 3 redirects', async () => {
    const {url} = await serve((res) => res.writeHead(302, {location: 'http://10.0.0.1/feed'}).end());
    const refusing = createRssAdapter({guard: async (u) => { if (u.hostname === '10.0.0.1') throw new Error('rss: feed url points at a private address'); }, timeoutMs: 300, baseDelayMs: 1});
    await expect(refusing.search({terms: [], feed: {url}}, SINCE, budget(5), never)).rejects.toThrow('private address');
    const loop = await serve((res) => res.writeHead(302, {location: '/feed.xml'}).end());
    await expect(rss.search({terms: [], feed: {url: loop.url}}, SINCE, budget(5), never)).rejects.toThrow('more than 3 times');
  });
});
