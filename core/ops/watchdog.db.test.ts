// T-013 against the local database: a silent job gets one operator alert, not one every run, and
// its problem is forgotten once the job succeeds again. A missing webhook fails the run (R3).
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {localStack} from '../local-stack';
import {slackAlert} from './alert';
import {watchdogJob} from './watchdog';

const {url, key, rest} = localStack();
const sent: string[] = [];
const fake = () => async (text: string) => void sent.push(text);
const run = () => watchdogJob(url, key, 'https://hooks.slack.com/services/test', fake);
const okRun = (finished: string) => rest('job_runs', {method: 'POST', body: JSON.stringify(
  {job: 'retention', correlation_id: crypto.randomUUID(), started_at: finished, finished_at: finished, status: 'ok'})});

beforeAll(async () => {
  await rest('job_runs?job=eq.retention', {method: 'DELETE'});
  await rest('ops_alerts?key=eq.job_silent:retention', {method: 'DELETE'});
});
afterAll(async () => {
  await rest('job_runs?job=in.(retention,watchdog)', {method: 'DELETE'});
  await rest('ops_alerts?key=like.job_silent:*', {method: 'DELETE'});
});

describe('watchdog on the local database', () => {
  it('alerts once per silent job and clears the problem when the job succeeds', async () => {
    await okRun(new Date(Date.now() - 2 * 86_400_000).toISOString()); // retention: 2 days ago
    await run();
    expect(sent.filter((t) => t.includes('retention job'))).toHaveLength(1);
    await run();
    expect(sent.filter((t) => t.includes('retention job'))).toHaveLength(1); // not again

    await okRun(new Date().toISOString());
    await run();
    expect(await (await rest('ops_alerts?key=eq.job_silent:retention')).json()).toEqual([]);
  });

  it('fails the run, recorded, when the webhook is not set', async () => {
    await expect(watchdogJob(url, key, undefined)).rejects.toThrow('OPS_SLACK_WEBHOOK_URL');
    const [last] = (await (await rest('job_runs?select=status,error&job=eq.watchdog&order=started_at.desc&limit=1')).json()) as {status: string; error: string}[];
    expect(last).toEqual({status: 'failed', error: 'OPS_SLACK_WEBHOOK_URL is not set'});
  });

  it('never puts a bad webhook value in its error (it is a secret)', async () => {
    const bad = 'display_information: secret-ish';
    expect(() => slackAlert(bad)).toThrow('OPS_SLACK_WEBHOOK_URL is not a Slack webhook URL');
    await expect(watchdogJob(url, key, bad)).rejects.not.toThrow(bad);
    const [last] = (await (await rest('job_runs?select=error&job=eq.watchdog&order=started_at.desc&limit=1')).json()) as {error: string}[];
    expect(last.error).not.toContain('secret-ish');
  });
});
