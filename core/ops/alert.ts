// Operator alerts (operations.md "Monitoring and alerts"): one Slack incoming webhook,
// OPS_SLACK_WEBHOOK_URL. Only text Murmur writes goes here: never post content, emails or tokens.
// The webhook URL is a secret: no error from here may contain it (errors land in job_runs and logs).
import {http} from '../http/client.ts';

export type SendAlert = (text: string) => Promise<void>;

export function slackAlert(webhookUrl: string): SendAlert {
  if (!URL.canParse(webhookUrl) || !webhookUrl.startsWith('https://hooks.slack.com/')) {
    throw new Error('OPS_SLACK_WEBHOOK_URL is not a Slack webhook URL (https://hooks.slack.com/…)');
  }
  return async (text) => {
    const res = await http(webhookUrl, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({text}),
      timeoutMs: 10_000,
      retries: 2, // a retry after a lost reply can post twice; twice beats never (R3)
    }).catch((err: unknown) => {
      throw new Error(`operator alert failed: ${err instanceof Error ? err.name : 'network error'}`); // the message may hold the URL
    });
    if (!res.ok) throw new Error(`operator alert failed: ${res.status}`); // the body can echo the URL's parts
  };
}
