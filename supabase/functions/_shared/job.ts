// Every job function: pg_cron calls it with the secret key in `apikey` (ADR-025). Supabase's own
// JWT check is off for jobs (config.jsonc), because the new secret keys aren't JWTs, so the key
// is checked here.
const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
const secretKey = keys.default;
const supabaseUrl = Deno.env.get('SUPABASE_URL');

const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/** Compares hashes, so the time taken says nothing about how much of the key matched. */
async function sameKey(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.every((x, i) => x === b[i]);
}

export function serveJob(name: string, run: (supabaseUrl: string, secretKey: string) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (!secretKey || !supabaseUrl) return new Response(`${name}: SUPABASE_SECRET_KEYS or SUPABASE_URL missing`, {status: 500});
    if (!(await sameKey(req.headers.get('apikey') ?? '', secretKey))) return new Response('unauthorized', {status: 401});
    try {
      return Response.json(await run(supabaseUrl, secretKey));
    } catch {
      // runJob has already written the failed job_runs row with the reason.
      return new Response(`${name} failed: see job_runs`, {status: 500});
    }
  });
}
