// Tests and local scripts only: the local Supabase stack's URL and secret key (sb_secret_…), from `supabase status`.
// The local keys are fixed demo values, never real secrets.
import {execFileSync} from 'node:child_process';

export function localStack() {
  const env = Object.fromEntries(
    execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'env'], {encoding: 'utf8', timeout: 30_000})
      .split('\n').map(line => line.match(/^(\w+)="(.*)"$/)).filter(m => m !== null).map(m => [m[1], m[2]]),
  );
  const url: string = env.API_URL;
  const key: string = env.SECRET_KEY;
  const rest = (path: string, init: RequestInit = {}) => fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {apikey: key, 'content-type': 'application/json', ...init.headers},
    signal: AbortSignal.timeout(10_000),
  });
  return {url, key, rest};
}
