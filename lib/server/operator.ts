import 'server-only';
import {notFound} from 'next/navigation';
import {restClient} from '@/core/rest';
import {currentUser} from './auth';
import {isOperator} from './operator-ids';

/** Everyone else gets the not-found page (with a 200 status, since the page streams) and no data. */
export async function requireOperator() {
  const me = await currentUser();
  if (!isOperator(me.id, process.env.OPERATOR_USER_IDS)) notFound();
  return me;
}

/** The database with the secret key: RLS doesn't apply. Only after requireOperator(). */
export function operatorRest() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set for operator pages');
  return restClient(url, key);
}
