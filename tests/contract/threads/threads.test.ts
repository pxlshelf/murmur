// TST-100 for Threads: the adapter against a local server playing responses shaped like Meta's
// documented example (not recorded yet: see fixtures/README.md). Never the live API.
import {readFileSync} from 'node:fs';
import {createServer, type IncomingHttpHeaders, type ServerResponse, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterEach, describe, expect, it} from 'vitest';
import {createThreadsAdapter} from '../../../core/adapters/threads/adapter';
import type {RateBudget} from '../../../core/adapters/types';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const SINCE = new Date('2026-12-27T00:00:00Z');
const never = new AbortController().signal;
const budget = (n: number): RateBudget => ({take: () => n-- > 0});
const TOKEN = 'test-token-not-real';

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

async function serve(handler: (url: URL, res: ServerResponse) => void) {
  const seen: {url: URL; headers: IncomingHttpHeaders}[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fixture');
    seen.push({url, headers: req.headers});
    handler(url, res);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return {threads: createThreadsAdapter({token: TOKEN, baseUrl: base, timeoutMs: 300, baseDelayMs: 1}), seen};
}

const json = (res: ServerResponse, body: string, status = 200) =>
  res.writeHead(status, {'content-type': 'application/json'}).end(body);

describe('Threads adapter (TST-100)', () => {
  it('success: recent search paged back with until, normalised to posts', async () => {
    const {threads, seen} = await serve((u, res) => json(res, fixture(u.searchParams.has('until') ? 'search-empty.json' : 'search-page.json')));
    const r = await threads.search({terms: ['supabase']}, SINCE, budget(10), never);

    expect(seen).toHaveLength(2);
    expect(seen[0].url.pathname).toBe('/keyword_search');
    expect(Object.fromEntries(seen[0].url.searchParams)).toMatchObject({q: 'supabase', search_type: 'RECENT', since: '1798329600', limit: '100'});
    expect(seen[1].url.searchParams.get('until')).toBe(String(Date.parse('2026-12-27T09:30:00Z') / 1000)); // the oldest post
    expect(r.cursor).toBe('2026-12-27T18:40:11.000Z'); // the newest post

    const posts = r.payloads.flatMap((p) => threads.normalise(p));
    expect(posts.map((p) => p.canonicalUrl)).toEqual([
      'https://www.threads.com/@maker.jane/post/DSq1aBcDeFg',
      'https://www.threads.com/@devtom/post/DSq2hIjKlMn', // built from the shortcode
    ]); // the third has no link, so it is left out
    expect(posts[0]).toEqual({
      externalId: '18050206876707110', canonicalUrl: 'https://www.threads.com/@maker.jane/post/DSq1aBcDeFg',
      authorHandle: 'maker.jane', title: null, body: expect.stringContaining('Supabase'),
      publishedAt: '2026-12-27T18:40:11.000Z', language: null, engagement: {},
    });
  });

  it('sends the token in a header, never in the URL or the stored request key', async () => {
    const {threads, seen} = await serve((_, res) => json(res, fixture('search-empty.json')));
    const r = await threads.search({terms: ['supabase']}, SINCE, budget(10), never);
    expect(seen[0].headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(seen[0].url.toString()).not.toContain(TOKEN);
    expect(r.payloads[0].requestKey).not.toContain(TOKEN);
  });

  it('stops when the run budget is spent, with no cursor', async () => {
    const {threads, seen} = await serve((_, res) => json(res, fixture('search-page.json')));
    const r = await threads.search({terms: ['supabase', 'neon']}, SINCE, budget(1), never);
    expect(seen).toHaveLength(1);
    expect(r.cursor).toBeUndefined();
  });

  it('a 429 is a rate limit', async () => {
    const {threads} = await serve((_, res) => res.writeHead(429, {'retry-after': '120'}).end());
    const r = await threads.search({terms: ['supabase']}, SINCE, budget(5), never);
    expect(r.rateLimit).toEqual({retryAfterS: 120});
  });

  it('refusals and changed shapes fail loudly', async () => {
    const denied = await serve((_, res) => json(res, '{"error":{"message":"Invalid OAuth access token","code":190}}', 400));
    await expect(denied.threads.search({terms: ['supabase']}, SINCE, budget(5), never)).rejects.toThrow('threads: keyword_search answered 400: Invalid OAuth access token (code 190)');
    const changed = await serve((_, res) => json(res, '{"results": []}'));
    await expect(changed.threads.search({terms: ['supabase']}, SINCE, budget(5), never)).rejects.toThrow('response shape changed');
  });
});
