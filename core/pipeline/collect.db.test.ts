// TST-191 against the local database through the real REST store: runs at the same time never
// share a pair, only one holds the job lock, and the same payload stored twice is one row.
import {afterAll, describe, expect, it} from 'vitest';
import {localStack} from '../local-stack';
import {restCollectStore} from './collect';

const {url, key, rest} = localStack();
const store = restCollectStore(url, key);
const topicId = crypto.randomUUID();
const requestKey = `test-${crypto.randomUUID()}`;

afterAll(async () => {
  await rest(`topics?id=eq.${topicId}`, {method: 'DELETE'}); // its sources go with it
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

  it('the same payload saved twice is stored once', async () => {
    const [run] = (await (await rest('job_runs?select=id', {method: 'POST', headers: {prefer: 'return=representation'},
      body: JSON.stringify({job: 'collect-test', correlation_id: crypto.randomUUID()})})).json()) as {id: string}[];
    const p = {source: 'hn' as const, requestKey, fetchedAt: new Date().toISOString(), payload: {hits: [], nbPages: 0}};
    await store.savePayloads([p], run.id);
    await store.savePayloads([p], run.id);
    const rows = (await (await rest(`raw_payloads?select=job_run_id&request_key=eq.${requestKey}`)).json()) as unknown[];
    expect(rows).toEqual([{job_run_id: run.id}]);
    await rest(`job_runs?id=eq.${run.id}`, {method: 'DELETE'});
  });
});
