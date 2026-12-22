// pg_cron calls this every 5 minutes (migration *_watchdog.sql).
import {watchdogJob} from '../../../core/ops/watchdog.ts';
import {serveJob} from '../_shared/job.ts';

serveJob('watchdog', (url, key) => watchdogJob(url, key, Deno.env.get('OPS_SLACK_WEBHOOK_URL')));
