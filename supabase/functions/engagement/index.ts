// pg_cron calls this every hour at 20 past (migration *_rescore.sql).
import {engagementJob} from '../../../core/pipeline/engagement.ts';
import {serveJob} from '../_shared/job.ts';

serveJob('engagement', engagementJob);
