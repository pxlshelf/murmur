// pg_cron calls this every 15 minutes (migration *_collect_job.sql).
import {collectJob} from '../../../core/pipeline/collect.ts';
import {serveJob} from '../_shared/job.ts';

serveJob('collect', collectJob);
