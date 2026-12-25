// REQ-030 and REQ-031: the worked examples and bucket boundaries from docs/prd.md "Scoring specification".
import {describe, expect, it} from 'vitest';
import {bucketOf, explain, score, type ScoreInput} from './score';

const hn: ScoreInput = {
  kind: 'brand', source: 'hn', match: {term: 'supabase', kind: 'keyword', inTitle: true},
  post: {title: 'Leaving Supabase', body: null}, ageHours: 2, replies: 4,
  reach: 0.9, speed: 0.95, label: {intent: 'churn_risk', sentiment: -0.6, aboutTopic: true},
};

describe('scoring v1', () => {
  it('matches the worked example: 92, Act now', () => {
    const s = score(hn);
    expect(s.total).toBe(92);
    expect(s.bucket).toBe('act_now');
    expect(s.signals.speed.points).toBeCloseTo(19);
  });

  it('renormalises when Reach and Speed are not available (the RSS example: 88)', () => {
    const s = score({...hn, source: 'blog', reach: null, speed: null});
    expect(s.total).toBe(88);
    expect(s.signals.reach).toEqual({available: false, value: 0, points: 0});
  });

  it('puts the bucket boundaries at 50 and 75', () => {
    expect([49, 50, 74, 75].map(bucketOf)).toEqual(['fyi', 'review', 'review', 'act_now']);
  });

  it('scores rules only without a label: intent phrases give 0.5, sentiment is not available', () => {
    const asking = score({...hn, label: null, post: {title: 'Looking for a Supabase alternative', body: null}});
    expect(asking.rulesOnly).toBe(true);
    expect(asking.signals.intent.value).toBe(0.5);
    expect(asking.signals.sentiment.available).toBe(false);
    expect(score({...hn, label: null}).signals.intent.value).toBe(0);
  });

  it('weighs relevance by where the term matched and by the label', () => {
    const rel = (i: Partial<ScoreInput>) => score({...hn, ...i}).signals.relevance.value;
    expect(rel({match: {term: 'supabase', kind: 'keyword', inTitle: false}})).toBe(0.7);
    expect(rel({match: {term: 'neon', kind: 'competitor', inTitle: true}})).toBe(0.6);
    expect(rel({label: {intent: null, sentiment: 0, aboutTopic: false}})).toBeCloseTo(0.3);
  });

  it('measures Client hunting speed as freshness times the reply factor', () => {
    const speed = (ageHours: number, replies: number | null) => score({...hn, kind: 'client_hunting', ageHours, replies, speed: null}).signals.speed.value;
    expect(speed(6, null)).toBe(0.75);
    expect(speed(6, 5)).toBeCloseTo(0.525);
    expect(speed(6, 11)).toBeCloseTo(0.3);
    expect(speed(30, 0)).toBe(0);
  });
});

describe('explain (REQ-042)', () => {
  it('says why each signal scored what it did, from the stored inputs', () => {
    const rules = {...hn, label: null};
    const why = explain(rules, score(rules).signals, 'Hacker News');
    expect(why.relevance).toMatch(/is in the (title|text)/);
    expect(why.reach).toContain('Hacker News posts from the last 14 days');
    expect(why.intent).toMatch(/^Has (one|none) of “looking for”/);
    expect(why.sentiment).toBe('Needs AI labels, which are not on yet');
  });

  it('says when there is nothing to compare yet', () => {
    const input = {...hn, label: null, reach: null, speed: null};
    const why = explain(input, score(input).signals, 'Hacker News');
    expect([why.reach, why.speed]).toEqual(['No engagement figures to compare yet', 'No engagement change to compare yet']);
  });
});
