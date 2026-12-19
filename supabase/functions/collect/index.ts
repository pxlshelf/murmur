// pg_cron calls this every 15 minutes (migration *_collect_job.sql). It only checks the caller and
// runs core/pipeline/collect.ts. Supabase's own JWT check is off for it (config.jsonc), because the
// new secret keys aren't JWTs; the key is checked here instead.
import {collectJob} from '../../../core/pipeline/collect.ts';

const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
const secretKey = keys.default;
const supabaseUrl = Deno.env.get('SUPABASE_URL');

const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/** Compares hashes, so the time taken says nothing about how much of the key matched. */
async function sameKey(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.every((x, i) => x === b[i]);
}

Deno.serve(async (req) => {
  if (!secretKey || !supabaseUrl) return new Response('collect: SUPABASE_SECRET_KEYS or SUPABASE_URL missing', {status: 500});
  if (!(await sameKey(req.headers.get('apikey') ?? '', secretKey))) return new Response('unauthorized', {status: 401});
  try {
    return Response.json(await collectJob(supabaseUrl, secretKey));
  } catch {
    // runJob has already written the failed job_runs row with the reason.
    return new Response('collect failed: see job_runs', {status: 500});
  }
});
