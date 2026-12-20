// TST-191 against the local database through the real REST store: runs at the same time never
// share a pair, only one holds the job lock, and the same payload stored twice is one row.
import {afterAll, describe, expect, it} from 'vitest';
import {localStack} from '../local-stack';
import {restCollectStore} from './collect';

const {url, key, rest} = localStack();
const store = restCollectStore(url, key);
const topicId = crypto.randomUUID();
const requestKey = `test-${crypto.randomUUID()}`;
const externalId = `test-${crypto.randomUUID()}`;

afterAll(async () => {
  await rest(`topics?id=eq.${topicId}`, {method: 'DELETE'}); // its sources go with it
  await rest(`posts?external_id=eq.${externalId}`, {method: 'DELETE'});
  await rest(`raw_payloads?request_key=eq.${requestKey}`, {method: 'DELETE'});
});

describe('collect store on the local database (TST-191)', () => {
  it('two runs at once claim disjoint pairs, and only one takes the job lock', async () => {
    const [ws] = (await (await rest('workspaces?select=id&name=eq.Workspace%20A')).json()) as {id: string}[];
    await rest('topics', {method: 'POST', body: JSON.stringify({id: topicId, workspace_id: ws.id, kind: 'brand', name: 'claim test'})});
    const due = new Date(Date.now() - 365 * 86_400_000).toISOString(); // older than anything else due
    const sources = [1, 2, 3, 4, 5].map((n) => ({workspace_id: ws.id, topic_id: topicId, source: 'rss',
      config: {url: `https://x${n}.example/feed`}, next_collect_at: due}));
    expect((await rest('topic_sources', {method: 'POST', body: JSON.stringify(sources)})).status).toBe(201);

    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    const [mine, theirs] = await Promise.all([store.claim(a, 3), store.claim(b, 3)]);
    const ids = [...mine, ...theirs].filter((c) => c.config && typeof c.config === 'object' && 'url' in c.config
      && String(c.config.url).endsWith('.example/feed')).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(5);

    const locks = await Promise.all([store.tryLock(a), store.tryLock(b)]);
    expect(locks.filter(Boolean)).toHaveLength(1);
    await store.releaseLock(locks[0] ? a : b);
    expect(await store.tryLock(b)).toBe(true);
    await store.releaseLock(b);
  });

  it('store_fetch twice with the same input stores one payload, one post and one snapshot (TST-190)', async () => {
    const [run] = (await (await rest('job_runs?select=id', {method: 'POST', headers: {prefer: 'return=representation'},
      body: JSON.stringify({job: 'collect-test', correlation_id: crypto.randomUUID()})})).json()) as {id: string}[];
    const p = {source: 'hn' as const, requestKey, fetchedAt: '2026-12-20T00:00:00.000Z', payload: {hits: [], nbPages: 0}};
    const post = {external_id: externalId, canonical_url: 'https://a.example/x', author_handle: 'pg', title: 't', body: 'b',
      published_at: '2026-12-19T00:00:00.000Z', language: null, likes: 5, comments: 1, shares: null, views: null};
    await store.saveFetch(p, [post, post], run.id); // the same post twice in one payload is fine
    const read = async () => (await (await rest(
      `posts?select=xmin,url_hash,stage,raw_payload_id,post_engagement(likes,observed_at)&source=eq.hn&external_id=eq.${externalId}`)).json()) as unknown[];
    const first = await read();
    await store.saveFetch(p, [post], run.id);
    expect(await read()).toEqual(first); // xmin unchanged: the row wasn't even rewritten
    expect(first).toMatchObject([{stage: 'normalised', post_engagement: [{likes: 5}]}]);
    const raws = (await (await rest(`raw_payloads?select=id&request_key=eq.${requestKey}`)).json()) as unknown[];
    expect(raws).toHaveLength(1);
    await rest(`job_runs?id=eq.${run.id}`, {method: 'DELETE'});
  });
});
