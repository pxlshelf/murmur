// The score step (T-032): score_inputs rows become stored scores. The rules are core/domain/score.test.ts.
import {describe, expect, it} from 'vitest';
import {scoreBatch, type ToScore} from './score';

const row: ToScore = {
  id: 'tp1', kind: 'brand', keywords: ['supabase'], excludes: [], competitors: [], source: 'hn', news: false,
  title: 'Supabase is slow today', body: null, age_hours: 2, replies: 3, reach: null, speed: null, label: null,
};

describe('score step', () => {
  it('scores rules only and stores the inputs without the post text', async () => {
    const {scores: [s]} = await scoreBatch([row]);
    expect(s).toMatchObject({topic_post_id: 'tp1', scoring_version: 'v1', rules_only: true});
    expect(JSON.stringify(s.inputs)).not.toContain('slow today');
    expect(s.total).toBe(58); // relevance 25 + source 4 over the 50 points available
  });

  it('gives the same hash for the same inputs and a new one when they change (TST-090)', async () => {
    const {scores: [a, b, c]} = await scoreBatch([row, {...row}, {...row, replies: 4}]);
    expect(a.inputs_hash).toBe(b.inputs_hash);
    expect(c.inputs_hash).not.toBe(a.inputs_hash);
  });

  it('scores Google News as news and other feeds as blogs', async () => {
    const {scores: [news, blog]} = await scoreBatch([{...row, source: 'rss', news: true}, {...row, source: 'rss'}]);
    expect(news.total).toBeGreaterThan(blog.total);
  });

  it('scores with the AI label when there is one', async () => {
    const {scores: [s]} = await scoreBatch([{...row, label: {intent: 'churn_risk', sentiment: -0.8, aboutTopic: true}}]);
    expect(s).toMatchObject({rules_only: false, total: 95, bucket: 'act_now'}); // (25 + 20 + 8 + 4) of 60
  });

  it('unmatches a post the gate no longer lets in (an edited Topic)', async () => {
    expect(await scoreBatch([{...row, excludes: ['slow']}])).toEqual({scores: [], unmatched: [row.id]});
  });
});
