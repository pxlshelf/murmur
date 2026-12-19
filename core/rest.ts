// Supabase's REST API with a secret key, for server code and jobs only (it bypasses RLS).
// The key goes in `apikey` only: new secret keys (sb_secret_…) are not JWTs, and the gateway
// rejects them as a Bearer token. Every call times out after 10 s.
import {http} from './http/client.ts';

export type Rest = (path: string, init?: {method?: string; body?: unknown; prefer?: string}) => Promise<Response>;

export function restClient(supabaseUrl: string, secretKey: string): Rest {
  return async (path, {method = 'GET', body, prefer} = {}) => {
    const res = await http(`${supabaseUrl}/rest/v1/${path}`, {
      method,
      headers: {apikey: secretKey, 'content-type': 'application/json', ...(prefer ? {prefer} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: 10_000,
    });
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} failed: ${res.status} ${await res.text()}`);
    return res;
  };
}
