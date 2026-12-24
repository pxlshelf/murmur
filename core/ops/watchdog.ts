// The `watchdog` job, every 5 minutes (T-013, T-025): asks ops_problems() in SQL for every open
// problem (silent jobs, sources down, dead letters, freshness, a stale canary, DB size), posts one
// operator alert per new problem, and forgets a problem once it's fixed. Sent first, remembered
// after: if remembering fails the alert repeats, never goes missing.
import {restClient} from '../rest.ts';
import {restRunStore, runJob, type RunCounts} from '../pipeline/run.ts';
import {slackAlert, type SendAlert} from './alert.ts';

export function watchdogJob(
  supabaseUrl: string, secretKey: string, webhookUrl: string | undefined, toSend: (url: string) => SendAlert = slackAlert,
): Promise<RunCounts> {
  const rest = restClient(supabaseUrl, secretKey);
  return runJob('watchdog', async ({log}) => {
    if (!webhookUrl) throw new Error('OPS_SLACK_WEBHOOK_URL is not set');
    const send = toSend(webhookUrl); // checks it every run, so a bad value fails the run, recorded
    const problems = (await (await rest('rpc/ops_problems', {method: 'POST', body: {}})).json()) as {key: string; message: string}[];
    const open = new Set(((await (await rest('ops_alerts?select=key')).json()) as {key: string}[]).map((a) => a.key));
    let sent = 0;
    for (const {key, message} of problems) {
      if (open.delete(key)) continue; // already told
      await send(`Murmur: ${message}`);
      await rest('ops_alerts', {method: 'POST', body: {key}, prefer: 'resolution=ignore-duplicates'});
      sent++;
    }
    // What's left in `open` is fixed.
    for (const key of open) await rest(`ops_alerts?key=eq.${encodeURIComponent(key)}`, {method: 'DELETE'});
    log('info', `problems ${problems.length}, alerts sent ${sent}, cleared ${open.size}`);
    return {items_in: problems.length, items_out: sent, items_failed: 0, cost_usd: 0};
  }, restRunStore(supabaseUrl, secretKey));
}
