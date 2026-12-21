// pg_cron calls this every 5 minutes (migration *_watchdog.sql).
import {slackAlert} from '../../../core/ops/alert.ts';
import {watchdogJob} from '../../../core/ops/watchdog.ts';
import {serveJob} from '../_shared/job.ts';

const webhook = Deno.env.get('OPS_SLACK_WEBHOOK_URL');
serveJob('watchdog', (url, key) => watchdogJob(url, key, webhook ? slackAlert(webhook) : null));
