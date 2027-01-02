import {createLogger} from '@/core/log';
import {confirmationCode, readCallback} from '@/lib/server/meta-signed-request';
import {originOf} from '@/lib/server/safe-next';

// POST /api/meta/delete: Meta's data deletion callback. Murmur stores no data tied to a Threads
// user's account (only public posts found by keyword, which age out: docs/privacy.md), so the
// request is complete on arrival. Meta wants {url, confirmation_code} back.
export async function POST(request: Request) {
  const checked = await readCallback(request);
  if (checked instanceof Response) return checked;
  const code = confirmationCode(checked.userId, checked.secret);
  createLogger({job: 'meta-delete', correlation_id: code})('info', 'threads data deletion callback received');
  return Response.json({url: `${originOf(request.headers)}/privacy#deletion`, confirmation_code: code});
}
