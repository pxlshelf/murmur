import {createLogger} from '@/core/log';
import {readCallback} from '@/lib/server/meta-signed-request';

// POST /api/meta/uninstall: Meta calls this when someone removes Murmur from their Threads account.
// Murmur keeps no Threads accounts or tokens for users (ADR-029), so there is nothing to revoke.
export async function POST(request: Request) {
  const checked = await readCallback(request);
  if (checked instanceof Response) return checked;
  createLogger({job: 'meta-uninstall'})('info', 'threads uninstall callback received');
  return new Response(null, {status: 200});
}
