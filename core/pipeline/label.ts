// The `label` job (architecture.md "AI stage"), every 10 minutes: store the results of ended
// batches, then send the next scored topic posts that fit under today's caps as one batch. One run
// at a time: the job lock (ADR-025). The Batch API client is passed in (the Edge Function builds it
// from the Anthropic SDK), so this file stays importable from both Node and Deno.
import {LABEL_MODEL, LABEL_PROMPT_VERSION, costUsd, labelParams, parseLabel, withinCaps, type ToLabel} from '../ai/label.ts';
import type {Logger} from '../log.ts';
import {restClient} from '../rest.ts';
import {restRunStore, runJob, type RunCounts} from './run.ts';

const BATCH = 1000;
const LOCK_S = 300;

export type BatchResult = {
  custom_id: string;
  result:
    | {type: 'succeeded'; message: {stop_reason: string | null; content: {type: string; text?: string}[]; usage: {input_tokens: number; output_tokens: number}}}
    | {type: 'errored' | 'canceled' | 'expired'};
};
export type Batches = {
  create(requests: {custom_id: string; params: ReturnType<typeof labelParams>}[]): Promise<string>;
  ended(id: string): Promise<boolean>;
  results(id: string): AsyncIterable<BatchResult>;
};
export type LabelRow = ToLabel & {topic_spent: number; workspace_spent: number};
export type ResultRow = {
  custom_id: string; status: string; output: object | null; confidence: number | null;
  input_tokens: number | null; output_tokens: number | null; cost_usd: number;
};
export type LabelStore = {
  tryLock(run: string): Promise<boolean>;
  releaseLock(run: string): Promise<void>;
  openBatches(): Promise<string[]>;
  saveResults(batch: string, rows: ResultRow[]): Promise<number>;
  toLabel(limit: number): Promise<LabelRow[]>;
  saveRequests(batch: string, rows: {topic_post_id: string; input_hash: string; cost_usd: number}[]): Promise<number>;
};

const none: RunCounts = {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};

async function sha256(s: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** One batch result as a stored row: a good label, or the reason there is none (never a silent default). */
export function toResultRow(r: BatchResult): ResultRow {
  const empty = {output: null, confidence: null, input_tokens: null, output_tokens: null, cost_usd: 0};
  if (r.result.type !== 'succeeded') return {custom_id: r.custom_id, status: r.result.type, ...empty}; // not billed
  const m = r.result.message;
  const text = m.content.map((b) => (b.type === 'text' ? b.text ?? '' : '')).join('');
  const parsed = m.stop_reason === 'end_turn' ? parseLabel(text) : null;
  return {
    custom_id: r.custom_id,
    status: parsed ? 'succeeded' : 'invalid',
    output: parsed ? parsed.label : {raw: text.slice(0, 500), stop_reason: m.stop_reason},
    confidence: parsed?.confidence ?? null,
    input_tokens: m.usage.input_tokens,
    output_tokens: m.usage.output_tokens,
    cost_usd: costUsd(m.usage),
  };
}

/** `batches` is null without an API key: the run is still recorded (the watchdog expects one), and labels nothing. */
export async function label(store: LabelStore, batches: Batches | null, runId: string, log: Logger): Promise<RunCounts> {
  if (!batches) {
    log('info', 'no ANTHROPIC_API_KEY: nothing labelled, posts stay scored by rules only');
    return none;
  }
  if (!(await store.tryLock(runId))) {
    log('info', 'another label run holds the lock');
    return none;
  }
  try {
    let stored = 0;
    let failed = 0;
    let cost = 0;
    for (const id of await store.openBatches()) {
      if (!(await batches.ended(id))) continue;
      const rows: ResultRow[] = [];
      for await (const r of batches.results(id)) rows.push(toResultRow(r));
      stored += await store.saveResults(id, rows);
      failed += rows.filter((r) => r.status !== 'succeeded').length;
      cost += rows.reduce((n, r) => n + r.cost_usd, 0);
    }
    const inputs = await store.toLabel(BATCH);
    const spent = new Map<string, number>();
    for (const r of inputs) {
      spent.set(r.topic_id, Number(r.topic_spent));
      spent.set(r.workspace_id, Number(r.workspace_spent));
    }
    const picked = withinCaps(inputs, spent);
    let sent = 0;
    if (picked.length) {
      const requests = picked.map((p) => ({custom_id: p.row.id, params: labelParams(p.row)}));
      const batch = await batches.create(requests);
      // shortcut: a failure between create and save orphans the batch and labels its posts again next run; rare, and the caps still bound it.
      sent = await store.saveRequests(batch, await Promise.all(picked.map(async (p, i) => ({
        topic_post_id: p.row.id, input_hash: await sha256(JSON.stringify(requests[i].params)), cost_usd: p.usd,
      }))));
    }
    log('info', `stored ${stored} labels (${failed} without one), sent ${sent} of ${inputs.length} waiting`);
    return {items_in: inputs.length, items_out: sent, items_failed: failed, cost_usd: cost};
  } finally {
    await store.releaseLock(runId);
  }
}

export function labelJob(supabaseUrl: string, secretKey: string, batches: Batches | null): Promise<RunCounts> {
  const rest = restClient(supabaseUrl, secretKey);
  const rpc = async (fn: string, body: object) => (await rest(`rpc/${fn}`, {method: 'POST', body})).json();
  const store: LabelStore = {
    tryLock: async (run) => (await rpc('try_job_lock', {p_job: 'label', p_holder: run, p_ttl_s: LOCK_S})) === true,
    releaseLock: async (run) => { await rest('rpc/release_job_lock', {method: 'POST', body: {p_job: 'label', p_holder: run}}); },
    openBatches: async () => (await rpc('open_label_batches', {})) as string[],
    saveResults: async (batch, rows) => (await rpc('save_label_results', {p_batch: batch, p_rows: rows})) as number,
    toLabel: async (limit) => (await rpc('label_inputs', {p_limit: limit, p_prompt_version: LABEL_PROMPT_VERSION})) as LabelRow[],
    saveRequests: async (batch, rows) =>
      (await rpc('save_label_requests', {p_batch: batch, p_model: LABEL_MODEL, p_prompt_version: LABEL_PROMPT_VERSION, p_rows: rows})) as number,
  };
  return runJob('label', ({runId, log}) => label(store, batches, runId, log), restRunStore(supabaseUrl, secretKey));
}
