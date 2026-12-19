// Every job runs through runJob (NFR-015, R3 "no silent failure"): it writes a job_runs row when
// the job starts and updates it when it ends, ok or failed. A failure is recorded first, then
// thrown again, so it is never swallowed.
import {createLogger, redact, type Logger} from '../log.ts';
import {restClient} from '../rest.ts';

export type RunCounts = {items_in: number; items_out: number; items_failed: number; cost_usd: number};
export type RunResult = RunCounts & {status: 'ok' | 'failed'; error?: string};

export type RunStore = {
  start(job: string, correlationId: string): Promise<string>; // returns the job_runs id
  finish(id: string, result: RunResult): Promise<void>;
};

const NONE: RunCounts = {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};

export async function runJob(
  job: string,
  work: (ctx: {runId: string; correlationId: string; log: Logger}) => Promise<RunCounts>,
  store: RunStore,
  write?: (line: string) => void,
): Promise<RunCounts> {
  const correlationId = crypto.randomUUID();
  const log = createLogger({job, correlation_id: correlationId}, write);
  const started = Date.now();
  const id = await store.start(job, correlationId);
  try {
    const counts = await work({runId: id, correlationId, log});
    await store.finish(id, {...counts, status: 'ok'});
    log('info', 'job finished', {duration_ms: Date.now() - started});
    return counts;
  } catch (err) {
    const error = redact(err instanceof Error ? err.message : String(err)) || 'unknown error';
    await store.finish(id, {...NONE, status: 'failed', error});
    log('error', 'job failed', {duration_ms: Date.now() - started, error});
    throw err;
  }
}

// The real store: job_runs through Supabase's REST API with a secret key (server and jobs only).
export function restRunStore(supabaseUrl: string, secretKey: string): RunStore {
  const rest = restClient(supabaseUrl, secretKey);
  return {
    async start(job, correlationId) {
      const res = await rest('job_runs?select=id', {method: 'POST', body: {job, correlation_id: correlationId}, prefer: 'return=representation'});
      const [row] = (await res.json()) as {id: string}[];
      return row.id;
    },
    async finish(id, result) {
      await rest(`job_runs?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', body: {...result, finished_at: new Date().toISOString()}, prefer: 'return=minimal',
      });
    },
  };
}
