// The circuit breaker and rate budget per source (architecture.md "Breaker state"), kept in
// source_state. collect reads every row at the start of a run and writes back the ones it changed
// at the end; the job lock makes it the only writer.
// Only sources with one upstream have a breaker. Each RSS feed is its own site, so a broken feed
// fails its own pair (backoff, then a dead letter) and never stops the other feeds.

export type BreakerState = 'closed' | 'open' | 'half_open';
export type SourceRow = {
  source: string; breaker: BreakerState; consecutive_failures: number;
  opened_at: string | null; next_probe_at: string | null;
  window_started_at: string | null; requests_in_window: number;
  last_success_at: string | null; last_error: string | null;
};

export const HAS_BREAKER = new Set(['hn', 'youtube', 'bluesky', 'reddit', 'threads']);
/** Consecutive failed calls that open the breaker. */
export const FAILURES_TO_OPEN = 5;
/** Requests per source per hour (PROPOSED; HN's stated limit is 10,000, integrations.md). */
// shortcut: Bluesky's limits without an account are unpublished; 300 an hour is a guess well under any seen, raise it once 429s stay at zero.
// threads: Meta allows 2,200 keyword queries a rolling 24 hours per user, so about 90 an hour (integrations.md).
export const HOURLY_BUDGET: Record<string, number> = {hn: 1000, rss: 1000, bluesky: 300, threads: 90};
const HOUR = 3_600_000;
const MIN = 60_000;

const iso = (ms: number) => new Date(ms).toISOString();

export function initialRow(source: string): SourceRow {
  return {source, breaker: 'closed', consecutive_failures: 0, opened_at: null, next_probe_at: null,
    window_started_at: null, requests_in_window: 0, last_success_at: null, last_error: null};
}

/**
 * call: go ahead. probe: the one call that tests an open breaker. skip: wait until next_probe_at.
 * half_open means a probe is already running in this run.
 */
export function mayCall(s: SourceRow, now: number): 'call' | 'probe' | 'skip' {
  if (s.breaker === 'closed' || !HAS_BREAKER.has(s.source)) return 'call';
  if (s.breaker === 'half_open') return 'skip';
  return !s.next_probe_at || now >= Date.parse(s.next_probe_at) ? 'probe' : 'skip';
}

export function onSuccess(s: SourceRow, now: number): SourceRow {
  return {...s, breaker: 'closed', consecutive_failures: 0, opened_at: null, next_probe_at: null,
    last_success_at: iso(now), last_error: null};
}

/** Wait 5, then 15, then 60 minutes, then hourly, counted from when the breaker first opened. */
function probeGap(openedAt: number, now: number): number {
  const open = now - openedAt;
  return open < 5 * MIN ? 5 * MIN : open < 20 * MIN ? 15 * MIN : 60 * MIN;
}

/** A 429 or quota error (`rateLimited`) opens the breaker at once; so does a failed probe. */
export function onFailure(s: SourceRow, now: number, error: string, rateLimited = false): SourceRow {
  const failures = s.consecutive_failures + 1;
  const opens = HAS_BREAKER.has(s.source) && (rateLimited || s.breaker !== 'closed' || failures >= FAILURES_TO_OPEN);
  if (!opens) return {...s, consecutive_failures: failures, last_error: error};
  const openedAt = s.opened_at ? Date.parse(s.opened_at) : now;
  return {...s, breaker: 'open', consecutive_failures: failures, opened_at: iso(openedAt),
    next_probe_at: iso(now + probeGap(openedAt, now)), last_error: error};
}

/** Requests left this hour; a window older than an hour starts again. */
export function budgetLeft(s: SourceRow, now = Date.now()): number {
  const fresh = !s.window_started_at || now - Date.parse(s.window_started_at) >= HOUR;
  return Math.max(0, (HOURLY_BUDGET[s.source] ?? 0) - (fresh ? 0 : s.requests_in_window));
}

export function addRequests(s: SourceRow, now: number, n: number): SourceRow {
  if (n === 0) return s;
  const fresh = !s.window_started_at || now - Date.parse(s.window_started_at) >= HOUR;
  return fresh
    ? {...s, window_started_at: iso(now), requests_in_window: n}
    : {...s, requests_in_window: s.requests_in_window + n};
}
