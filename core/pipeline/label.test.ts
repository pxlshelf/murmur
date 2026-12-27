// The label job (T-045, REQ-032): every failure leaves the post without a label and says why
// (it stays scored by rules only), and the job sends only what fits under the caps.
import {describe, expect, it} from 'vitest';
import {label, toResultRow, type BatchResult, type Batches, type LabelRow, type LabelStore, type ResultRow} from './label';

const ok = (text: string, stop_reason = 'end_turn'): BatchResult => ({
  custom_id: 'tp1',
  result: {type: 'succeeded', message: {stop_reason, content: [{type: 'text', text}], usage: {input_tokens: 400, output_tokens: 30}}},
});
const good = JSON.stringify({about_topic: true, intent: 'buying', sentiment: 0.2, confidence: 0.8});

describe('toResultRow (fault injection)', () => {
  it('stores a good label with its real cost', () => {
    expect(toResultRow(ok(good))).toMatchObject({
      status: 'succeeded', output: {aboutTopic: true, intent: 'buying', sentiment: 0.2}, confidence: 0.8, input_tokens: 400,
    });
    expect(toResultRow(ok(good)).cost_usd).toBeCloseTo(400 * 0.05e-6 + 30 * 0.25e-6, 12);
  });

  it.each([
    ['malformed output', ok('{"intent": "buying"'), 'invalid'],
    ['a cut-off answer', ok(good, 'max_tokens'), 'invalid'],
    ['a refusal', ok('', 'refusal'), 'invalid'],
    ['an errored request (overload, timeout)', {custom_id: 'tp1', result: {type: 'errored'}} as BatchResult, 'errored'],
    ['an expired request', {custom_id: 'tp1', result: {type: 'expired'}} as BatchResult, 'expired'],
  ])('%s gives no label, with the reason', (_, r, status) => {
    const row = toResultRow(r);
    expect(row.status).toBe(status);
    expect(row.confidence).toBeNull();
  });
});

const waiting = (id: string, extra: Partial<LabelRow> = {}): LabelRow => ({
  id, workspace_id: 'ws1', topic_id: 't1', name: 'Startups', kind: 'niche', keywords: ['saas'],
  title: 'Looking for a CRM', body: null, topic_spent: 0, workspace_spent: 0, ...extra,
});

function fakes(open: Record<string, boolean>, inputs: LabelRow[]) {
  const saved: {results: [string, ResultRow[]][]; requests: [string, unknown[]][]} = {results: [], requests: []};
  const sent: unknown[][] = [];
  const store: LabelStore = {
    tryLock: async () => true,
    releaseLock: async () => {},
    openBatches: async () => Object.keys(open),
    saveResults: async (b, rows) => { saved.results.push([b, rows]); return rows.length; },
    toLabel: async () => inputs,
    saveRequests: async (b, rows) => { saved.requests.push([b, rows]); return rows.length; },
  };
  const batches: Batches = {
    create: async (requests) => { sent.push(requests); return 'msgbatch_new'; },
    ended: async (id) => open[id],
    results: async function* () { yield ok(good); },
  };
  return {store, batches, saved, sent};
}
const log = () => {};

describe('label job', () => {
  it('stores ended batches, waits on running ones, and sends the next batch', async () => {
    const f = fakes({msgbatch_done: true, msgbatch_running: false}, [waiting('tp2'), waiting('tp3')]);
    const counts = await label(f.store, f.batches, 'run1', log);
    expect(f.saved.results.map(([b]) => b)).toEqual(['msgbatch_done']);
    expect(f.sent[0]).toHaveLength(2);
    expect(f.saved.requests[0][0]).toBe('msgbatch_new');
    expect(counts).toMatchObject({items_in: 2, items_out: 2, items_failed: 0});
  });

  it('without an API key, labels nothing and touches nothing', async () => {
    const f = fakes({msgbatch_done: true}, [waiting('tp2')]);
    expect(await label(f.store, null, 'run1', log)).toMatchObject({items_in: 0, items_out: 0});
    expect(f.saved.results).toEqual([]);
  });

  it('sends nothing for a Topic already at its cap today (TST-080)', async () => {
    const f = fakes({}, [waiting('tp2', {topic_spent: 0.1})]);
    await label(f.store, f.batches, 'run1', log);
    expect(f.sent).toEqual([]);
  });
});
