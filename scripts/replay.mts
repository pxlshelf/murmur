// `npm run replay -- --stage normalise|gate --from <date> --to <date> [--allow-production]`
// Redoes a stage over a time range (docs/operations.md, RB-02). Uses SUPABASE_URL and
// SUPABASE_SECRET_KEY when both are set, else the local stack. Writes a job_runs row (`replay`)
// and an audit_log row (`replay.ran`).
import {createHnAdapter} from '../core/adapters/hn/adapter.ts';
import {createRssAdapter} from '../core/adapters/rss/adapter.ts';
import {localStack} from '../core/local-stack.ts';
import {assertSandbox, parseArgs, replay} from '../core/pipeline/replay.ts';
import {restClient} from '../core/rest.ts';
import {restRunStore, runJob} from '../core/pipeline/run.ts';

const args = parseArgs(process.argv.slice(2));
const env = process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY
  ? {url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY}
  : localStack();
assertSandbox(env.url, args.allowProduction);
const rest = restClient(env.url, env.key);
const counts = await runJob('replay', async ({runId}) => {
  // Logged before it acts, so a replay that fails half way is on record too (RB-02).
  await rest('audit_log', {method: 'POST', prefer: 'return=minimal', body: {action: 'replay.ran', target_type: 'job_run',
    target_id: runId, details: {stage: args.stage, from: args.from, to: args.to, host: new URL(env.url).hostname}}});
  return replay(rest, {hn: createHnAdapter(), // Replay reads stored payloads only, so the RSS adapter is never allowed to fetch.
    rss: createRssAdapter({guard: async () => { throw new Error('replay never fetches'); }})}, args, runId);
}, restRunStore(env.url, env.key));
console.log(`replay ${args.stage} ${args.from} → ${args.to}:`, counts);
