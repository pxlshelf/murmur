// TST-193 against the local database: replaying normalise over a range gives back the same posts
// (rewriting none) and repairs a changed one; replaying the gate puts posts back in its queue.
import {readFileSync} from 'node:fs';
import {afterAll, describe, expect, it} from 'vitest';
import {createHnAdapter} from '../adapters/hn/adapter';
import {localStack} from '../local-stack';
import {restClient} from '../rest';
import {toPostRows} from './normalise';
import {replay} from './replay';

const {url, key, rest} = localStack();
const hn = createHnAdapter();
const requestKey = `test-replay-${crypto.randomUUID()}`;
const fetchedAt = '2001-01-01T00:00:00.000Z'; // a range no other test or collect run touches
const payload = JSON.parse(readFileSync(new URL('../../tests/contract/hn/fixtures/search-page.json', import.meta.url), 'utf8'));
const raw = {source: 'hn' as const, requestKey, fetchedAt, payload};
const ids = hn.normalise(raw).map((p) => p.externalId);
const inIds = `external_id=in.(${ids.join(',')})`;

afterAll(async () => {
  await rest(`posts?source=eq.hn&${inIds}`, {method: 'DELETE'});
  await rest(`raw_payloads?request_key=eq.${requestKey}`, {method: 'DELETE'});
});

describe('replay on the local database (TST-193)', () => {
  it('normalise: the same range gives the same posts, and a changed post is put back', async () => {
    const [run] = (await (await rest('job_runs?select=id', {method: 'POST', headers: {prefer: 'return=representation'},
      body: JSON.stringify({job: 'replay-test', correlation_id: crypto.randomUUID()})})).json()) as {id: string}[];
    const db = restClient(url, key);
    await db('rpc/store_fetch', {method: 'POST', body: {p_run: run.id, p_source: 'hn', p_request_key: requestKey,
      p_fetched_at: fetchedAt, p_payload: payload, p_posts: toPostRows(hn.normalise(raw))}});
    const read = async () => (await (await rest(`posts?select=external_id,xmin,title,body&source=eq.hn&${inIds}&order=external_id`)).json()) as {title: string}[];
    const first = await read();
    expect(first.length).toBe(ids.length);

    const range = {stage: 'normalise' as const, from: '2000-12-31T00:00:00Z', to: '2001-01-02T00:00:00Z'};
    expect(await replay(db, {hn}, range, run.id)).toEqual({items_in: 1, items_out: 0, items_failed: 0, cost_usd: 0});
    expect(await read()).toEqual(first); // xmin too: nothing was rewritten

    await rest(`posts?source=eq.hn&external_id=eq.${ids[0]}`, {method: 'PATCH', body: JSON.stringify({title: 'broken by a bad parser'})});
    expect((await replay(db, {hn}, range, run.id)).items_out).toBe(1);
    expect((await read()).map((p) => p.title)).toEqual(first.map((p) => p.title));

    const start = new Date(Date.now() - 60_000).toISOString();
    await rest(`posts?source=eq.hn&${inIds}`, {method: 'PATCH', body: JSON.stringify({stage: 'deduped', status: 'done'})});
    const gate = await replay(db, {}, {stage: 'gate', from: start, to: new Date(Date.now() + 60_000).toISOString()}, run.id);
    expect(gate.items_in).toBeGreaterThanOrEqual(ids.length);
    const back = (await (await rest(`posts?select=status&source=eq.hn&${inIds}`)).json()) as {status: string}[];
    expect(back.every((p) => p.status === 'ready')).toBe(true);
    await rest(`job_runs?id=eq.${run.id}`, {method: 'DELETE'});
  });
});
