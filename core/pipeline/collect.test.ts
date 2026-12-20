// collect with a fake store, fake adapters and a fake clock (TST-192). The real database side is
// supabase/tests/collect.test.sql and collect.db.test.ts.
import {describe, expect, it} from 'vitest';
import type {FetchResult, SourceAdapter, TopicQuery} from '../adapters/types';
import {collect, type Claimed, type CollectStore} from './collect';
import {backoffMs, MAX_ATTEMPTS} from './retry';

const NOW = Date.parse('2026-12-20T00:00:00Z');
const MIN = 60_000;
const quiet = () => {};

function item(over: Partial<Claimed> = {}): Claimed {
  return {id: 'p1', workspace_id: 'w1', source: 'hn', config: {}, cursor: null, etag: null, last_modified: null,
    attempts: 0, terms: ['supabase'], ...over};
}

function fakeStore(items: Claimed[], locked = true) {
  const calls = {saved: 0, posts: [] as number[], updates: [] as [string, Record<string, unknown>][], released: false, claimed: false};
  const store: CollectStore = {
    tryLock: async () => locked,
    releaseLock: async () => void (calls.released = true),
    claim: async () => ((calls.claimed = true), items),
    saveFetch: async (_p, posts) => void (calls.saved++, calls.posts.push(posts.length)),
    update: async (id, _run, patch) => void calls.updates.push([id, patch]),
  };
  return {store, calls};
}

function fakeAdapter(result: FetchResult | Error, seen: TopicQuery[] = [], normalise: SourceAdapter['normalise'] = () => []): SourceAdapter {
  return {
    source: 'hn',
    search: async (q) => {
      seen.push(q);
      if (result instanceof Error) throw result;
      return result;
    },
    refreshEngagement: async () => ({payloads: []}),
    checkDeleted: async () => ({deleted: []}),
    normalise,
  };
}

const payload = {source: 'hn' as const, requestKey: 'k', fetchedAt: '', payload: {}};
const deps = (store: CollectStore, adapter: SourceAdapter, extra = {}) => ({
  store, adapters: {hn: adapter, rss: adapter}, googleNewsOn: async () => false, runId: 'run1', log: quiet,
  now: () => NOW, random: () => 0.5, ...extra,
});

describe('collect', () => {
  it('does nothing when another run holds the lock', async () => {
    const {store, calls} = fakeStore([item()], false);
    expect(await collect(deps(store, fakeAdapter({payloads: []})))).toMatchObject({items_in: 0});
    expect(calls.claimed).toBe(false);
  });

  it('stores payloads, moves the cursor on, and schedules the next run', async () => {
    const {store, calls} = fakeStore([item()]);
    const seen: TopicQuery[] = [];
    const counts = await collect(deps(store, fakeAdapter({payloads: [payload, payload], cursor: '2026-12-19T23:00:00.000Z'}, seen)));
    expect(counts).toMatchObject({items_in: 1, items_out: 1, items_failed: 0});
    expect(seen).toEqual([{terms: ['supabase'], feed: undefined}]);
    expect(calls.saved).toBe(2);
    expect(calls.updates).toEqual([['p1', {
      locked_until: null, locked_by: null, attempts: 0, last_error: null,
      next_collect_at: new Date(NOW + 60 * MIN).toISOString(), cursor: '2026-12-19T23:00:00.000Z',
    }]]);
    expect(calls.released).toBe(true);
  });

  it('a failure backs off and counts; the last allowed try makes a dead letter', async () => {
    const {store, calls} = fakeStore([item({attempts: 0}), item({id: 'p2', attempts: MAX_ATTEMPTS.collect - 1})]);
    const counts = await collect(deps(store, fakeAdapter(new Error('hn: search_by_date answered 503'))));
    expect(counts).toMatchObject({items_in: 2, items_out: 0, items_failed: 2});
    expect(calls.updates[0][1]).toMatchObject({attempts: 1, status: 'ready', last_error: 'hn: search_by_date answered 503',
      next_collect_at: new Date(NOW + 60_000).toISOString()}); // 2^1 × 30 s × (0.5 + 0.5)
    expect(calls.updates[1][1]).toMatchObject({attempts: MAX_ATTEMPTS.collect, status: 'dead'});
  });

  it('a rate limit waits at least Retry-After but is not counted as a failure', async () => {
    const {store, calls} = fakeStore([item({attempts: 2})]);
    await collect(deps(store, fakeAdapter({payloads: [payload], rateLimit: {retryAfterS: 2 * 3600}})));
    expect(calls.saved).toBe(1);
    expect(calls.updates[0][1]).toMatchObject({attempts: 0, last_error: 'rate limited',
      next_collect_at: new Date(NOW + 120 * MIN).toISOString()});
  });

  it('RSS: sends the stored validators; Google News is skipped while its flag is off', async () => {
    const seen: TopicQuery[] = [];
    const {store, calls} = fakeStore([
      item({id: 'feed', source: 'rss', config: {url: 'https://supabase.com/rss.xml'}, etag: '"v1"'}),
      item({id: 'gn', source: 'rss', config: {google_news: true}}),
    ]);
    await collect(deps(store, fakeAdapter({payloads: [], validators: {etag: '"v2"', lastModified: null}}, seen)));
    expect(seen).toEqual([{terms: ['supabase'], feed: {url: 'https://supabase.com/rss.xml', etag: '"v1"', lastModified: null}}]);
    expect(calls.updates.map(([id, p]) => [id, p.etag])).toEqual([['feed', '"v2"'], ['gn', undefined]]);
  });

  it('an unknown source or a bad feed config fails that pair only', async () => {
    const {store, calls} = fakeStore([item({id: 'yt', source: 'youtube'}), item({id: 'bad', source: 'rss', config: {url: 'file:///x'}}), item()]);
    const counts = await collect(deps(store, fakeAdapter({payloads: []})));
    expect(counts).toMatchObject({items_out: 1, items_failed: 2});
    expect(calls.updates.map(([, p]) => p.last_error)).toEqual(['no adapter for source youtube', 'rss: config needs an http(s) url', null]);
  });

  it('past the run time, the rest are handed back for the next run', async () => {
    let t = NOW;
    const {store, calls} = fakeStore([item(), item({id: 'p2'})]);
    const adapter = fakeAdapter({payloads: []});
    const slow = {...adapter, search: async (q: TopicQuery, s: Date, b: never, sig: AbortSignal) => ((t += 101_000), adapter.search(q, s, b, sig))};
    await collect(deps(store, slow as SourceAdapter, {now: () => t}));
    expect(calls.updates[1]).toEqual(['p2', {locked_until: null, locked_by: null}]);
  });

  it('normalises each payload into posts; an unreadable one is stored with no posts, then the pair fails', async () => {
    const post = {externalId: '1', canonicalUrl: 'https://a.example/', authorHandle: null, title: 't', body: null,
      publishedAt: '2026-12-20T00:00:00.000Z', language: null, engagement: {}};
    const ok = fakeStore([item()]);
    await collect(deps(ok.store, fakeAdapter({payloads: [payload]}, [], () => [post, post])));
    expect(ok.calls.posts).toEqual([2]);

    const bad = fakeStore([item()]);
    const counts = await collect(deps(bad.store, fakeAdapter({payloads: [payload]}, [], () => { throw new Error('hn: hit shape changed'); })));
    expect(bad.calls.posts).toEqual([0]);
    expect(counts.items_failed).toBe(1);
    expect(bad.calls.updates[0][1]).toMatchObject({last_error: 'hn: hit shape changed', attempts: 1});
  });

  it('releases the lock even when claiming fails', async () => {
    const {store, calls} = fakeStore([]);
    store.claim = async () => { throw new Error('db down'); };
    await expect(collect(deps(store, fakeAdapter({payloads: []})))).rejects.toThrow('db down');
    expect(calls.released).toBe(true);
  });
});

describe('backoffMs (TST-192)', () => {
  it('doubles from 30 s, stops at 1 h, and spreads by 0.5 to 1.5', () => {
    const mid = () => 0.5;
    expect([1, 2, 3, 6, 7, 20].map((a) => backoffMs(a, mid))).toEqual([60_000, 120_000, 240_000, 1_920_000, 3_600_000, 3_600_000]);
    expect(backoffMs(1, () => 0)).toBe(30_000);
    expect(backoffMs(1, () => 0.999999)).toBeCloseTo(90_000, -1);
  });
});
