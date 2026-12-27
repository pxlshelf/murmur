// The `process` job (architecture.md "Jobs and schedules"), every 5 minutes: dedupe posts into
// stories (T-021, one database call), then gate them into Topics (T-022), then score the matches (T-032). One run at a time: the
// job lock (ADR-025).
import {restClient} from '../rest.ts';
import {matchBatch, type PostToGate, type TopicToGate} from './gate.ts';
import {restRunStore, runJob, type RunCounts} from './run.ts';
import {scoreBatch, type ToScore} from './score.ts';

const BATCH = 500;
const LOCK_S = 300;

export function processJob(supabaseUrl: string, secretKey: string): Promise<RunCounts> {
  const rest = restClient(supabaseUrl, secretKey);
  const rpc = async (fn: string, body: object) => (await rest(`rpc/${fn}`, {method: 'POST', body})).json();
  return runJob('process', async ({runId, log}) => {
    if ((await rpc('try_job_lock', {p_job: 'process', p_holder: runId, p_ttl_s: LOCK_S})) !== true) {
      log('info', 'another process run holds the lock');
      return {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};
    }
    try {
      const deduped = (await rpc('dedupe_posts', {p_limit: BATCH})) as number;
      const posts = (await rpc('posts_to_gate', {p_limit: BATCH})) as PostToGate[];
      // shortcut: reads every live Topic each run; fine for hundreds, page by workspace past ~5,000.
      const topics = (await (await rest(
        'topics?select=id,workspace_id,keywords,excludes,competitors,topic_sources(source,config,enabled)&deleted_at=is.null',
      )).json()) as TopicToGate[];
      const matched = posts.length
        ? ((await rpc('save_gate', {p_posts: posts.map((p) => p.id), p_matches: matchBatch(posts, topics)})) as number)
        : 0;
      // Scores at once, rules only for a new match; the label job re-queues a post when its AI label arrives (T-045).
      const {scores, unmatched} = await scoreBatch((await rpc('score_inputs', {p_limit: BATCH})) as ToScore[]);
      const scored = scores.length ? ((await rpc('save_scores', {p_scores: scores})) as number) : 0;
      // Left in the queue, they'd come back first every run.
      const dropped = unmatched.length ? ((await rpc('unmatch_topic_posts', {p_ids: unmatched})) as number) : 0;
      log('info', `deduped ${deduped}, gated ${posts.length}, new topic posts ${matched}, scored ${scored}, unmatched ${dropped}`);
      // items_in: posts gated this run; items_out: topic posts made (the gate's counts, REQ-028).
      return {items_in: posts.length, items_out: matched, items_failed: 0, cost_usd: 0};
    } finally {
      await rest('rpc/release_job_lock', {method: 'POST', body: {p_job: 'process', p_holder: runId}}); // returns no body
    }
  }, restRunStore(supabaseUrl, secretKey));
}
