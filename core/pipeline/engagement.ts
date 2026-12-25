// The `engagement` job (architecture.md "Jobs and schedules"), hourly: refresh the engagement of
// matched HN posts under 24 hours old and put them back in the score queue, so `process` scores
// them again (REQ-029). One run at a time: the job lock (ADR-025).
import {createHnAdapter} from '../adapters/hn/adapter.ts';
import type {RawPayload, SourceAdapter} from '../adapters/types.ts';
import type {Logger} from '../log.ts';
import {restClient} from '../rest.ts';
import {toPostRows, type PostRow} from './normalise.ts';
import {restRunStore, runJob, type RunCounts} from './run.ts';

const BATCH = 500;
const LOCK_S = 300;
const RUN_MS = 100_000;

export type EngagementStore = {
  tryLock(run: string): Promise<boolean>;
  releaseLock(run: string): Promise<void>;
  /** The HN breaker: 'closed' lets the job call; anything else waits for collect's probe. */
  breaker(): Promise<string>;
  toRefresh(limit: number): Promise<{id: string; external_id: string}[]>;
  saveFetch(payload: RawPayload, posts: PostRow[], run: string): Promise<void>;
  queueRescores(postIds: string[]): Promise<number>;
};

const none: RunCounts = {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};

export async function refresh(store: EngagementStore, hn: SourceAdapter, runId: string, log: Logger): Promise<RunCounts> {
  if (!(await store.tryLock(runId))) {
    log('info', 'another engagement run holds the lock');
    return none;
  }
  try {
    if ((await store.breaker()) !== 'closed') {
      log('info', 'hn breaker not closed: collect probes it first');
      return none;
    }
    const posts = await store.toRefresh(BATCH);
    if (!posts.length) return none;
    // shortcut: at most 5 requests a run, outside collect's hourly HN budget; count them there if HN ever limits Murmur.
    const r = await hn.refreshEngagement(posts.map((p) => p.external_id), AbortSignal.timeout(RUN_MS));
    for (const p of r.payloads) {
      // As in collect: an unreadable payload is still stored (REQ-025), then the run fails.
      let rows: PostRow[] = [];
      let unreadable: unknown;
      try {
        rows = toPostRows(hn.normalise(p));
      } catch (err) {
        unreadable = err;
      }
      await store.saveFetch(p, rows, runId);
      if (unreadable) throw unreadable;
    }
    const queued = await store.queueRescores(posts.map((p) => p.id));
    log('info', `refreshed ${posts.length} posts, queued ${queued} re-scores${r.rateLimit ? ', stopped by a rate limit' : ''}`);
    // items_in: posts asked about; items_out: topic posts queued for a re-score.
    return {items_in: posts.length, items_out: queued, items_failed: 0, cost_usd: 0};
  } finally {
    await store.releaseLock(runId);
  }
}

export function restEngagementStore(supabaseUrl: string, secretKey: string): EngagementStore {
  const rest = restClient(supabaseUrl, secretKey);
  const rpc = async (fn: string, body: object) => (await rest(`rpc/${fn}`, {method: 'POST', body})).json();
  return {
    tryLock: async (run) => (await rpc('try_job_lock', {p_job: 'engagement', p_holder: run, p_ttl_s: LOCK_S})) === true,
    releaseLock: async (run) => void (await rest('rpc/release_job_lock', {method: 'POST', body: {p_job: 'engagement', p_holder: run}})),
    async breaker() {
      const [row] = (await (await rest('source_state?select=breaker&source=eq.hn')).json()) as {breaker: string}[];
      return row?.breaker ?? 'closed'; // no row yet: collect has never failed
    },
    toRefresh: async (limit) => (await rpc('posts_to_refresh', {p_limit: limit})) as {id: string; external_id: string}[],
    async saveFetch(p, posts, run) {
      await rpc('store_fetch', {
        p_run: run, p_source: p.source, p_request_key: p.requestKey, p_fetched_at: p.fetchedAt, p_payload: p.payload, p_posts: posts,
      });
    },
    queueRescores: async (ids) => (await rpc('queue_rescores', {p_posts: ids})) as number,
  };
}

/** The whole job as the Edge Function runs it. */
export function engagementJob(supabaseUrl: string, secretKey: string): Promise<RunCounts> {
  return runJob('engagement', ({runId, log}) => refresh(restEngagementStore(supabaseUrl, secretKey), createHnAdapter(), runId, log),
    restRunStore(supabaseUrl, secretKey));
}
