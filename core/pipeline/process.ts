// The `process` job (architecture.md "Jobs and schedules"), every 5 minutes. Today: dedupe and
// stories (T-021), done by the database in one call. The relevance gate joins it in T-022.
import {restClient} from '../rest.ts';
import {restRunStore, runJob, type RunCounts} from './run.ts';

const BATCH = 500;

export function processJob(supabaseUrl: string, secretKey: string): Promise<RunCounts> {
  const rest = restClient(supabaseUrl, secretKey);
  return runJob('process', async () => {
    const deduped = (await (await rest('rpc/dedupe_posts', {method: 'POST', body: {p_limit: BATCH}})).json()) as number;
    return {items_in: deduped, items_out: deduped, items_failed: 0, cost_usd: 0};
  }, restRunStore(supabaseUrl, secretKey));
}
