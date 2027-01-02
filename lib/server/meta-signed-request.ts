import {createHmac, timingSafeEqual} from 'node:crypto';

// Meta's signed_request (uninstall and delete callbacks): "<sig>.<payload>", both base64url,
// sig = HMAC-SHA256(payload, app secret). Returns the Threads user id, or null if it isn't Meta's.
export function verifySignedRequest(signed: string, secret: string): string | null {
  const [sig, payload, extra] = signed.split('.');
  if (!sig || !payload || extra !== undefined) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {algorithm?: unknown; user_id?: unknown};
    if (String(data.algorithm).toUpperCase() !== 'HMAC-SHA256') return null;
    return typeof data.user_id === 'string' || typeof data.user_id === 'number' ? String(data.user_id) : null;
  } catch {
    return null;
  }
}

// The same request always gets the same code, so a retried callback is answered the same way.
export const confirmationCode = (userId: string, secret: string) =>
  createHmac('sha256', secret).update(`delete:${userId}`).digest('hex').slice(0, 16);

// Reads and checks a callback's form body; a Response when the request must be refused.
export async function readCallback(request: Request): Promise<{userId: string; secret: string} | Response> {
  const secret = process.env.THREADS_APP_SECRET;
  if (!secret) return Response.json({error: 'misconfigured'}, {status: 503});
  const form = await request.formData().catch(() => null);
  const signed = form?.get('signed_request');
  const userId = typeof signed === 'string' ? verifySignedRequest(signed, secret) : null;
  return userId ? {userId, secret} : Response.json({error: 'invalid signed_request'}, {status: 400});
}
