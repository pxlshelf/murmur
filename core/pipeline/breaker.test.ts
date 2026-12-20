import {describe, expect, it} from 'vitest';
import {addRequests, budgetLeft, initialRow, mayCall, onFailure, onSuccess} from './breaker';

const MIN = 60_000;
const t0 = Date.parse('2026-12-20T10:00:00Z');

describe('breaker', () => {
  it('opens after 5 failures in a row, and a success in between starts the count again', () => {
    let s = initialRow('hn');
    for (let i = 0; i < 4; i++) s = onFailure(s, t0, 'hn answered 500');
    expect(s.breaker).toBe('closed');
    expect(onFailure(onSuccess(s, t0), t0, 'x').breaker).toBe('closed');
    s = onFailure(s, t0, 'hn answered 500');
    expect(s).toMatchObject({breaker: 'open', opened_at: '2026-12-20T10:00:00.000Z', next_probe_at: '2026-12-20T10:05:00.000Z'});
    expect(mayCall(s, t0 + 4 * MIN)).toBe('skip');
    expect(mayCall(s, t0 + 5 * MIN)).toBe('probe');
  });

  it('a 429 opens it at once; failed probes wait 15, then 60 minutes, then hourly; a good probe closes it', () => {
    let s = onFailure(initialRow('hn'), t0, 'rate limited', true);
    expect(s.next_probe_at).toBe('2026-12-20T10:05:00.000Z');
    s = onFailure({...s, breaker: 'half_open'}, t0 + 5 * MIN, 'still 500');
    expect(s.next_probe_at).toBe('2026-12-20T10:20:00.000Z');
    s = onFailure({...s, breaker: 'half_open'}, t0 + 20 * MIN, 'still 500');
    expect(s.next_probe_at).toBe('2026-12-20T11:20:00.000Z');
    s = onFailure({...s, breaker: 'half_open'}, t0 + 80 * MIN, 'still 500');
    expect(s).toMatchObject({opened_at: '2026-12-20T10:00:00.000Z', next_probe_at: '2026-12-20T12:20:00.000Z'});
    expect(mayCall({...s, breaker: 'half_open'}, t0 + 999 * MIN)).toBe('skip'); // one probe at a time
    expect(onSuccess(s, t0 + 140 * MIN)).toMatchObject({breaker: 'closed', consecutive_failures: 0, opened_at: null,
      last_success_at: '2026-12-20T12:20:00.000Z', last_error: null});
  });

  it('RSS never opens: each feed fails on its own', () => {
    let s = initialRow('rss');
    for (let i = 0; i < 10; i++) s = onFailure(s, t0, 'feed answered 500', true);
    expect(s.breaker).toBe('closed');
    expect(mayCall(s, t0)).toBe('call');
  });
});

describe('rate budget', () => {
  it('counts requests per hour and starts a new window after one', () => {
    let s = addRequests(initialRow('hn'), t0, 900);
    expect(budgetLeft(s, t0 + 30 * MIN)).toBe(100);
    s = addRequests(s, t0 + 30 * MIN, 150);
    expect(budgetLeft(s, t0 + 59 * MIN)).toBe(0);
    expect(budgetLeft(s, t0 + 60 * MIN)).toBe(1000);
    expect(addRequests(s, t0 + 61 * MIN, 3)).toMatchObject({window_started_at: '2026-12-20T11:01:00.000Z', requests_in_window: 3});
  });
});
