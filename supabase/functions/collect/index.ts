// pg_cron calls this every 15 minutes (migration *_collect_job.sql).
import {collectJob} from '../../../core/pipeline/collect.ts';
import {serveJob} from '../_shared/job.ts';

// A and AAAA both asked; a missing record type is no answer, not an error.
const resolve = async (host: string) => (await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')]))
  .flatMap((r) => (r.status === 'fulfilled' ? r.value : []));

// A Threads user token (integrations.md "Threads"); without it no Topic can collect from Threads.
const threadsToken = Deno.env.get('THREADS_ACCESS_TOKEN') || undefined;

serveJob('collect', (url, key) => collectJob(url, key, resolve, threadsToken));
