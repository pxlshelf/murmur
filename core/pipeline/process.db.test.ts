// T-032 end to end on the local database: a run of the real process job gates a post into a Topic
// and scores it, and a second run adds nothing (TST-090, TST-190).
import {afterAll, describe, expect, it} from 'vitest';
import {localStack} from '../local-stack';
import {processJob} from './process';

const {url, key, rest} = localStack();
const topicId = crypto.randomUUID();
const externalId = `test-${crypto.randomUUID()}`;
const word = `zq${Date.now()}`; // a keyword only this test's post has

afterAll(async () => {
  await rest(`posts?external_id=eq.${externalId}`, {method: 'DELETE'}); // its topic posts and scores go with it
  await rest(`topics?id=eq.${topicId}`, {method: 'DELETE'});
});

describe('process job on the local database (T-032)', () => {
  it('matches and scores a post once, however often it runs', async () => {
    const [ws] = (await (await rest('workspaces?select=id&name=eq.Workspace%20A')).json()) as {id: string}[];
    await rest('topics', {method: 'POST', body: JSON.stringify({id: topicId, workspace_id: ws.id, kind: 'brand', name: word, keywords: [word]})});
    await rest('topic_sources', {method: 'POST', body: JSON.stringify({workspace_id: ws.id, topic_id: topicId, source: 'hn'})});
    await rest('posts', {method: 'POST', body: JSON.stringify({source: 'hn', external_id: externalId, title: `Trying ${word} today`,
      published_at: new Date(Date.now() - 3_600_000).toISOString(), stage: 'deduped'})});

    await processJob(url, key);
    const read = async () => (await (await rest(`topic_posts?select=stage,bucket,score_total,scores!scores_topic_post_id_fkey(id)&topic_id=eq.${topicId}`)).json()) as
      {stage: string; bucket: string; score_total: number; scores: {id: string}[]}[];
    const [first] = await read();
    expect(first).toMatchObject({stage: 'scored', scores: [expect.anything()]});
    expect(first.score_total).toBeGreaterThan(0);

    await processJob(url, key);
    expect(await read()).toEqual([first]);
  });
});
