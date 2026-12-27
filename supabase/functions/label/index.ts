// pg_cron calls this every 10 minutes (migration *_ai_labels.sql). Without ANTHROPIC_API_KEY in the
// project's secrets it labels nothing and every post stays scored by rules only.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import {labelJob, type Batches} from '../../../core/pipeline/label.ts';
import {serveJob} from '../_shared/job.ts';

const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const client = apiKey ? new Anthropic({apiKey, timeout: 30_000, maxRetries: 2}) : null;

const batches = (c: Anthropic): Batches => ({
  create: async (requests) => (await c.messages.batches.create({requests})).id,
  ended: async (id) => (await c.messages.batches.retrieve(id)).processing_status === 'ended',
  results: (id) => ({
    async *[Symbol.asyncIterator]() {
      yield* await c.messages.batches.results(id);
    },
  }),
});

serveJob('label', (url, key) => labelJob(url, key, client ? batches(client) : null));
