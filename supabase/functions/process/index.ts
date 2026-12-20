// pg_cron calls this every 5 minutes (migration *_dedupe.sql).
import {processJob} from '../../../core/pipeline/process.ts';
import {serveJob} from '../_shared/job.ts';

serveJob('process', processJob);
