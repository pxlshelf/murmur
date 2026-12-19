// Small helpers every adapter uses. Web APIs only (ADR-010).
import {retryAfterMs} from '../http/client.ts';

const NAMED: Record<string, string> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};

/** Decodes character references (&amp; &#39; &#x2F;); unknown or out-of-range ones stay as they are. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

/** Untrusted source HTML (<p>, <a>, entities) to plain text. Post text is never rendered as HTML. */
export function htmlToText(html: string): string {
  const text = html.replace(/<(p|br)\b[^>]*>/gi, '\n\n').replace(/<[^>]*>/g, '');
  return decodeEntities(text).replace(/\n{3,}/g, '\n\n').trim();
}

/** An absolute http(s) URL, or null. Links from sources are shown to people: no javascript: or data:. */
export function httpUrl(href: string, base?: string): string | null {
  try {
    const url = new URL(href.trim(), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** A 429 as FetchResult.rateLimit. Frees the connection. */
export async function rateLimitOf(res: Response): Promise<{retryAfterS?: number}> {
  await res.body?.cancel();
  const ms = retryAfterMs(res.headers.get('retry-after'));
  return {retryAfterS: ms === null ? undefined : Math.ceil(ms / 1000)};
}
