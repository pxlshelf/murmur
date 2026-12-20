import {describe, expect, it} from 'vitest';
import {ago, degraded, pairHealth} from './source-health';

const pair = {source: 'hn', config: {}, enabled: true, status: 'ready', attempts: 0, last_success_at: '2026-12-20T10:00:00Z'};
const closed = {source: 'hn', breaker: 'closed', since: null, rate_limited: false};
const open = {...closed, breaker: 'open', since: '2026-12-20T10:00:00Z'};

describe('source health', () => {
  it('names each state, paused and dead first', () => {
    expect(pairHealth(pair, closed)).toBe('collecting');
    expect(pairHealth(pair, undefined)).toBe('collecting');
    expect(pairHealth({...pair, last_success_at: null}, closed)).toBe('not_started');
    expect(pairHealth({...pair, attempts: 2}, closed)).toBe('retrying');
    expect(pairHealth(pair, open)).toBe('down');
    expect(pairHealth(pair, {...open, breaker: 'half_open', rate_limited: true})).toBe('rate_limited');
    expect(pairHealth({...pair, status: 'dead'}, closed)).toBe('down');
    expect(pairHealth({...pair, enabled: false, status: 'dead'}, open)).toBe('paused');
  });

  it('the alert names each source or feed in trouble once, worst first', () => {
    const blog = {...pair, source: 'rss', config: {url: 'https://supabase.com/rss.xml'}};
    const news = {...pair, source: 'rss', config: {google_news: true}, attempts: 1};
    expect(degraded([pair, {...pair, status: 'dead'}, blog, news, {...blog, enabled: false}], [open])).toEqual([
      {label: 'Hacker News', health: 'down', since: '2026-12-20T10:00:00Z'},
      {label: 'Google News', health: 'retrying', since: null},
    ]);
    expect(degraded([{...blog, status: 'dead'}], [])).toEqual([{label: 'supabase.com', health: 'down', since: null}]);
    expect(degraded([pair], [closed])).toEqual([]);
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    expect(ago('2026-12-20T11:35:00Z', now)).toBe('25 minutes ago');
    expect(ago('2026-12-20T09:00:00Z', now)).toBe('3 hours ago');
    expect(ago('2026-12-16T12:00:00Z', now)).toBe('4 days ago');
    expect(ago('2026-12-20T12:00:00Z', now)).toBe('just now');
  });
});
