// The `watchdog` job, every 5 minutes (T-013): finds jobs with no successful run for too long
// (silent_jobs in SQL), posts one operator alert per new problem, and forgets a problem once it's
// fixed. Sent first, remembered after: if remembering fails the alert repeats, never goes missing.
import {restClient} from '../rest.ts';
import {restRunStore, runJob, type RunCounts} from '../pipeline/run.ts';
import {slackAlert, type SendAlert} from './alert.ts';

const PREFIX = 'job_silent:';

export function watchdogJob(
  supabaseUrl: string, secretKey: string, webhookUrl: string | undefined, toSend: (url: string) => SendAlert = slackAlert,
): Promise<RunCounts> {
  const rest = restClient(supabaseUrl, secretKey);
  return runJob('watchdog', async ({log}) => {
    if (!webhookUrl) throw new Error('OPS_SLACK_WEBHOOK_URL is not set');
    const send = toSend(webhookUrl); // checks it every run, so a bad value fails the run, recorded
    const silent = (await (await rest('rpc/silent_jobs', {method: 'POST', body: {}})).json()) as {job: string; last_ok: string | null}[];
    const open = new Set(((await (await rest(`ops_alerts?select=key&key=like.${PREFIX}*`)).json()) as {key: string}[]).map((a) => a.key));
    let sent = 0;
    for (const {job, last_ok} of silent) {
      const key = PREFIX + job;
      if (open.delete(key)) continue; // already told
      await send(`Murmur: the ${job} job has not succeeded since ${last_ok ?? 'it was set up'}. See RB-09 in docs/operations.md.`);
      await rest('ops_alerts', {method: 'POST', body: {key}, prefer: 'resolution=ignore-duplicates'});
      sent++;
    }
    // What's left in `open` is no longer silent.
    for (const key of open) await rest(`ops_alerts?key=eq.${encodeURIComponent(key)}`, {method: 'DELETE'});
    log('info', `silent jobs ${silent.length}, alerts sent ${sent}, cleared ${open.size}`);
    return {items_in: silent.length, items_out: sent, items_failed: 0, cost_usd: 0};
  }, restRunStore(supabaseUrl, secretKey));
}
