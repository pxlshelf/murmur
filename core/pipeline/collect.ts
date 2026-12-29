// The `collect` job (architecture.md "Jobs and schedules"): for each due Topic × source pair,
// search the source, store the raw payloads and the posts made from them (normalise, ADR-026),
// and move the pair's cursor and next time on.
// One run at a time (job lock); each pair is leased to one run (SKIP LOCKED); a failed pair
// backs off and becomes a dead letter after MAX_ATTEMPTS.collect tries (TST-191, TST-192).
import type {Json} from '../database.types.ts';
import {createBlueskyAdapter} from '../adapters/bluesky/adapter.ts';
import {createHnAdapter} from '../adapters/hn/adapter.ts';
import {createThreadsAdapter} from '../adapters/threads/adapter.ts';
import {createRssAdapter, feedUrl, publicOnly, type Resolve} from '../adapters/rss/adapter.ts';
import type {Feed, FetchResult, RateBudget, RawPayload, SourceAdapter} from '../adapters/types.ts';
import {createFlags, restFlagLoader} from '../flags.ts';
import {redact, type Logger} from '../log.ts';
import {restClient} from '../rest.ts';
import {addRequests, budgetLeft, initialRow, mayCall, onFailure, onSuccess, type SourceRow} from './breaker.ts';
import {toPostRows, type PostRow} from './normalise.ts';
import {backoffMs, MAX_ATTEMPTS} from './retry.ts';
import {restRunStore, runJob, type RunCounts} from './run.ts';

/** One leased topic_sources row, with its Topic's keywords and competitors as terms. */
export type Claimed = {
  id: string; workspace_id: string; source: string; config: Json; cursor: Json;
  etag: string | null; last_modified: string | null; attempts: number; terms: string[];
};

export type CollectStore = {
  tryLock(run: string): Promise<boolean>;
  releaseLock(run: string): Promise<void>;
  claim(run: string, limit: number): Promise<Claimed[]>;
  /** Stores one response and its posts in one transaction (store_fetch); re-running changes nothing. */
  saveFetch(payload: RawPayload, posts: PostRow[], run: string): Promise<void>;
  /** Changes a pair only while this run still holds its lease. */
  update(id: string, run: string, patch: Record<string, Json>): Promise<void>;
  sourceRows(): Promise<SourceRow[]>;
  saveSourceRows(rows: SourceRow[]): Promise<void>;
};

export type CollectDeps = {
  store: CollectStore;
  adapters: Record<string, SourceAdapter>;
  googleNewsOn(workspaceId: string): Promise<boolean>;
  runId: string;
  log: Logger;
  now?: () => number;
  random?: () => number;
};

const BATCH = 20;
const LOCK_S = 300;
/** Stop starting pairs after this, well inside the Edge Function's 150 s limit. */
const RUN_MS = 100_000;
/** Minutes between collections of one pair (architecture.md: HN and RSS 60). */
const INTERVAL_MIN: Record<string, number> = {hn: 60, rss: 60, bluesky: 60, threads: 60};
/** Requests per source per run, shared by all its pairs (and never more than the hour's budget left). */
const RUN_BUDGET: Record<string, number> = {hn: 100, rss: 100, bluesky: 100, threads: 90};
/** A pair's first run looks back this far (PROPOSED). */
const FIRST_LOOKBACK_MS = 24 * 3_600_000;

const iso = (ms: number) => new Date(ms).toISOString();
const RELEASE = {locked_until: null, locked_by: null};

export async function collect(d: CollectDeps): Promise<RunCounts> {
  const now = d.now ?? Date.now;
  const counts: RunCounts = {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};
  if (!(await d.store.tryLock(d.runId))) {
    d.log('info', 'another collect run holds the lock');
    return counts;
  }
  const rows = new Map<string, SourceRow>();
  const used = new Map<string, number>();
  try {
    const started = now();
    const signal = AbortSignal.timeout(RUN_MS + 30_000); // no request outlives the run
    const items = await d.store.claim(d.runId, BATCH);
    counts.items_in = items.length;
    // A half_open row left by a run that died mid-probe is treated as open.
    for (const r of await d.store.sourceRows()) rows.set(r.source, r.breaker === 'half_open' ? {...r, breaker: 'open'} : r);
    const row = (source: string) => rows.get(source) ?? initialRow(source);
    const left: Record<string, number> = {};
    for (const item of items) {
      if (now() - started > RUN_MS) {
        await d.store.update(item.id, d.runId, RELEASE); // the next run takes it
        continue;
      }
      const decision = mayCall(row(item.source), now());
      if (decision === 'skip') { // breaker open: wait for the probe time, not a failure of this pair
        await d.store.update(item.id, d.runId, {...RELEASE, next_collect_at: row(item.source).next_probe_at});
        continue;
      }
      if (decision === 'probe') rows.set(item.source, {...row(item.source), breaker: 'half_open'});
      left[item.source] ??= Math.min(RUN_BUDGET[item.source] ?? 0, budgetLeft(row(item.source), now()));
      const budget: RateBudget = {take: () => {
        if (left[item.source] <= 0) return false;
        left[item.source]--;
        used.set(item.source, (used.get(item.source) ?? 0) + 1);
        return true;
      }};
      try {
        const called = await collectOne(d, item, budget, now, signal);
        counts.items_out++;
        if (called) {
          rows.set(item.source, called.rateLimited
            ? onFailure(row(item.source), now(), 'rate limited', true)
            : onSuccess(row(item.source), now()));
        }
      } catch (err) {
        counts.items_failed++;
        const attempts = item.attempts + 1;
        const dead = attempts >= MAX_ATTEMPTS.collect;
        const error = redact(err instanceof Error ? err.message : String(err));
        rows.set(item.source, onFailure(row(item.source), now(), error));
        await d.store.update(item.id, d.runId, {
          ...RELEASE, attempts, last_error: error, status: dead ? 'dead' : 'ready',
          next_collect_at: iso(now() + backoffMs(attempts, d.random)),
        });
        d.log(dead ? 'error' : 'warn', dead ? 'pair is now a dead letter' : 'pair failed, will retry', {item_id: item.id, error});
      }
    }
    return counts;
  } finally {
    const touched = [...new Set([...used.keys(), ...rows.keys()])].map((s) => addRequests(rows.get(s) ?? initialRow(s), now(), used.get(s) ?? 0));
    try {
      if (touched.length) await d.store.saveSourceRows(touched);
    } finally {
      await d.store.releaseLock(d.runId);
    }
  }
}

/** null when nothing was called (Google News with its flag off); else whether the source said slow down. */
async function collectOne(
  d: CollectDeps, item: Claimed, budget: RateBudget, now: () => number, signal: AbortSignal,
): Promise<{rateLimited: boolean} | null> {
  const adapter = d.adapters[item.source];
  const interval = INTERVAL_MIN[item.source];
  if (!adapter || !interval) throw new Error(`no adapter for source ${item.source}`);
  const next = (ms: number) => iso(now() + Math.max(ms, interval * 60_000));

  let feed: Feed | undefined;
  if (item.source === 'rss') {
    const url = feedUrl(item.config, item.terms, await d.googleNewsOn(item.workspace_id));
    if (!url) { // Google News while its flag is off: nothing to do until the next interval.
      await d.store.update(item.id, d.runId, {...RELEASE, attempts: 0, last_error: null, next_collect_at: next(0)});
      return null;
    }
    feed = {url, etag: item.etag, lastModified: item.last_modified};
  }
  const since = new Date(typeof item.cursor === 'string' ? item.cursor : now() - FIRST_LOOKBACK_MS);
  if (Number.isNaN(since.getTime())) throw new Error('cursor is not a time');

  const r: FetchResult = await adapter.search({terms: item.terms, feed}, since, budget, signal);
  for (const p of r.payloads) {
    // A payload the adapter can't read is still stored (REQ-025: replay after the parser is
    // fixed), with no posts; then the pair fails, so the shape change shows.
    let rows: PostRow[] = [];
    let unreadable: unknown;
    try {
      rows = toPostRows(adapter.normalise(p));
    } catch (err) {
      unreadable = err;
    }
    await d.store.saveFetch(p, rows, d.runId);
    if (unreadable) throw unreadable;
  }
  await d.store.update(item.id, d.runId, {
    ...RELEASE, attempts: 0,
    // A rate limit is the source's state, not this pair's fault: wait, but don't count it (the breaker does).
    last_error: r.rateLimit ? 'rate limited' : null,
    ...(r.rateLimit ? {} : {last_success_at: iso(now())}),
    next_collect_at: next((r.rateLimit?.retryAfterS ?? 0) * 1000),
    ...(r.cursor ? {cursor: r.cursor} : {}),
    ...(r.validators ? {etag: r.validators.etag, last_modified: r.validators.lastModified} : {}),
  });
  return {rateLimited: Boolean(r.rateLimit)};
}

export function restCollectStore(supabaseUrl: string, secretKey: string): CollectStore {
  const rest = restClient(supabaseUrl, secretKey);
  const rpc = async (fn: string, body: object) => (await rest(`rpc/${fn}`, {method: 'POST', body})).json();
  return {
    tryLock: async (run) => (await rpc('try_job_lock', {p_job: 'collect', p_holder: run, p_ttl_s: LOCK_S})) === true,
    releaseLock: async (run) => void (await rest('rpc/release_job_lock', {method: 'POST', body: {p_job: 'collect', p_holder: run}})),
    claim: async (run, limit) => (await rpc('claim_topic_sources', {p_run: run, p_limit: limit, p_lease_s: LOCK_S})) as Claimed[],
    async saveFetch(p, posts, run) {
      await rpc('store_fetch', {
        p_run: run, p_source: p.source, p_request_key: p.requestKey, p_fetched_at: p.fetchedAt, p_payload: p.payload, p_posts: posts,
      });
    },
    sourceRows: async () => (await (await rest('source_state?select=*')).json()) as SourceRow[],
    async saveSourceRows(rows) {
      await rest('source_state', {method: 'POST', body: rows, prefer: 'resolution=merge-duplicates,return=minimal'});
    },
    async update(id, run, patch) {
      await rest(`topic_sources?id=eq.${encodeURIComponent(id)}&locked_by=eq.${encodeURIComponent(run)}`, {
        method: 'PATCH', body: patch, prefer: 'return=minimal',
      });
    },
  };
}

/**
 * The whole job as the Edge Function runs it, with the real store, adapters and flags. Without a
 * Threads token there is no Threads adapter, so a Topic with Threads ticked fails that pair, visibly.
 */
export function collectJob(supabaseUrl: string, secretKey: string, resolve: Resolve, threadsToken?: string): Promise<RunCounts> {
  const flag = createFlags(restFlagLoader(supabaseUrl, secretKey));
  const adapters: Record<string, SourceAdapter> = {hn: createHnAdapter(), bluesky: createBlueskyAdapter(), rss: createRssAdapter({guard: publicOnly(resolve)})};
  if (threadsToken) adapters.threads = createThreadsAdapter({token: threadsToken});
  return runJob('collect', ({runId, log}) => collect({
    store: restCollectStore(supabaseUrl, secretKey), adapters, runId, log,
    googleNewsOn: async (ws) => (await flag('source.google_news_rss', ws))?.enabled === true,
  }), restRunStore(supabaseUrl, secretKey));
}
