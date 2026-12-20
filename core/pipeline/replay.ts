// Replay (REQ-025, T-023): redo a stage over a time range, after a parser or rule fix.
// - normalise: reads the stored raw payloads fetched in the range and runs them through the
//   adapters and store_fetch again. Same input, same posts: a post that didn't change isn't rewritten.
// - gate: puts the posts first seen in the range back in the gate queue; the next `process` run
//   gates them again. save_gate adds only new matches, so this is also the backfill for a new Topic.
// Dedupe has no replay: re-running it would count posts into their stories twice.
import type {Json} from '../database.types.ts';
import type {SourceAdapter, SourceId} from '../adapters/types.ts';
import type {Rest} from '../rest.ts';
import {toPostRows, type PostRow} from './normalise.ts';
import type {RunCounts} from './run.ts';

export const STAGES = ['normalise', 'gate'] as const;
export type ReplayStage = (typeof STAGES)[number];
export type ReplayRange = {stage: ReplayStage; from: string; to: string};

const PAGE = 20; // raw payloads per request: an HN page is up to ~200 KB

/** Local stack and murmur-dev only, unless the caller says production out loud (AGENTS.md rule 5). */
export function assertSandbox(supabaseUrl: string, allowProduction: boolean): void {
  const host = new URL(supabaseUrl).hostname;
  const sandbox = ['127.0.0.1', 'localhost', 'api.supabase.internal', 'qqnceukkrfngmmypmafz.supabase.co'].includes(host);
  if (!sandbox && !allowProduction) {
    throw new Error(`replay: ${host} is not the local stack or murmur-dev; pass --allow-production to run it there`);
  }
}

/** Parses `--stage normalise --from 2026-12-01 --to 2026-12-02 [--allow-production]`. */
export function parseArgs(argv: readonly string[]): ReplayRange & {allowProduction: boolean} {
  const value = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const stage = value('stage');
  if (!STAGES.includes(stage as ReplayStage)) throw new Error(`replay: --stage must be one of ${STAGES.join(', ')}`);
  const [from, to] = [value('from'), value('to')].map((v, i) => {
    const t = v ? Date.parse(v) : NaN;
    if (Number.isNaN(t)) throw new Error(`replay: --${i ? 'to' : 'from'} needs a date or time, like 2026-12-01`);
    return new Date(t).toISOString();
  });
  if (from >= to) throw new Error('replay: --from must be before --to');
  return {stage: stage as ReplayStage, from, to, allowProduction: argv.includes('--allow-production')};
}

type Raw = {id: string; source: SourceId; request_key: string; fetched_at: string; payload: Json};

export async function replay(
  rest: Rest, adapters: Partial<Record<SourceId, SourceAdapter>>, r: ReplayRange, runId: string,
): Promise<RunCounts> {
  const counts: RunCounts = {items_in: 0, items_out: 0, items_failed: 0, cost_usd: 0};
  const range = `created_at=gte.${encodeURIComponent(r.from)}&created_at=lt.${encodeURIComponent(r.to)}`;
  if (r.stage === 'gate') {
    const back = (await (await rest(`posts?select=id&stage=eq.deduped&status=eq.done&${range}`, {
      method: 'PATCH', body: {status: 'ready'}, prefer: 'return=representation',
    })).json()) as unknown[];
    return {...counts, items_in: back.length, items_out: back.length};
  }
  // Keyset paging on (fetched_at, id), so a page boundary never skips or repeats a payload.
  let after: Raw | undefined;
  for (;;) {
    const from = after
      ? `or=(fetched_at.gt.${encodeURIComponent(after.fetched_at)},and(fetched_at.eq.${encodeURIComponent(after.fetched_at)},id.gt.${after.id}))`
      : `fetched_at=gte.${encodeURIComponent(r.from)}`;
    const page = (await (await rest(
      `raw_payloads?select=id,source,request_key,fetched_at,payload&${from}&fetched_at=lt.${encodeURIComponent(r.to)}&order=fetched_at,id&limit=${PAGE}`,
    )).json()) as Raw[];
    for (const raw of page) {
      counts.items_in++;
      const adapter = adapters[raw.source];
      let rows: PostRow[];
      try {
        if (!adapter) throw new Error(`no adapter for ${raw.source}`);
        rows = toPostRows(adapter.normalise({source: raw.source, requestKey: raw.request_key, fetchedAt: raw.fetched_at, payload: raw.payload}));
      } catch {
        counts.items_failed++; // still unreadable: it stays stored for the next fix
        continue;
      }
      counts.items_out += (await (await rest('rpc/store_fetch', {method: 'POST', body: {
        p_run: runId, p_source: raw.source, p_request_key: raw.request_key, p_fetched_at: raw.fetched_at,
        p_payload: raw.payload, p_posts: rows,
      }})).json()) as number;
    }
    if (page.length < PAGE) return counts;
    after = page[page.length - 1];
  }
}
