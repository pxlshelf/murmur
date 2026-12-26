import 'server-only';
import {createServerClient} from '@supabase/ssr';
import {io} from 'next/cache';
import {cookies} from 'next/headers';
import type {Database} from '@/core/database.types';

export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; // the publishable key
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set');
  return {url, key};
}

// One client per request, acting as the signed-in user (RLS applies). Never the service role.
export async function supabaseServer() {
  const cookieStore = await cookies(); // first: marks the render as per-request before anything can throw at build time
  await io(); // the auth client reads the clock (session expiry): keep that out of the static shell
  const {url, key} = supabaseEnv();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(toSet) {
        try {
          for (const {name, value, options} of toSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
