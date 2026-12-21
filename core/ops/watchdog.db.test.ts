// T-013 against the local database: a silent job gets one operator alert, not one every run, and
// its problem is forgotten once the job succeeds again. A missing webhook fails the run (R3).
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {localStack} from '../local-stack';
import {watchdogJob} from './watchdog';

const {url, key, rest} = localStack();
const sent: string[] = [];
const send = async (text: string) => void sent.push(text);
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
    await watchdogJob(url, key, send);
    expect(sent.filter((t) => t.includes('retention job'))).toHaveLength(1);
    await watchdogJob(url, key, send);
    expect(sent.filter((t) => t.includes('retention job'))).toHaveLength(1); // not again

    await okRun(new Date().toISOString());
    await watchdogJob(url, key, send);
    expect(await (await rest('ops_alerts?key=eq.job_silent:retention')).json()).toEqual([]);
  });

  it('fails the run, recorded, when the webhook is not set', async () => {
    await expect(watchdogJob(url, key, null)).rejects.toThrow('OPS_SLACK_WEBHOOK_URL');
    const [last] = (await (await rest('job_runs?select=status,error&job=eq.watchdog&order=started_at.desc&limit=1')).json()) as {status: string; error: string}[];
    expect(last).toEqual({status: 'failed', error: 'OPS_SLACK_WEBHOOK_URL is not set'});
  });
});
