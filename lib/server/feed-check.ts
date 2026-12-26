import 'server-only';
import {lookup} from 'node:dns/promises';
import {createRssAdapter, publicOnly} from '@/core/adapters/rss/adapter';

// The same adapter collect uses, with shorter waits: a person is waiting on the form.
const rss = createRssAdapter({
  guard: publicOnly(async host => (await lookup(host, {all: true})).map(a => a.address)),
  timeoutMs: 5_000,
});

/** Fetches a feed once (REQ-013). Null if it reads as RSS or Atom, else why not, in words for the form. */
export async function checkFeed(url: string): Promise<string | null> {
  try {
    const r = await rss.search({terms: [], feed: {url}}, new Date(0), {take: () => true}, AbortSignal.timeout(20_000));
    if (r.rateLimit) return `${url}: the site asked us to slow down. Try again in a few minutes`;
    rss.normalise(r.payloads[0]);
    return null;
  } catch (err) {
    if ((err as {code?: string}).code === 'ENOTFOUND') return `${url}: no site has that name`;
    // The adapter's own refusals say what is wrong; anything else is the site not answering.
    const message = err instanceof Error && err.message.startsWith('rss: ') ? err.message.slice(5) : `${url} didn't answer`;
    return message.startsWith(url) ? message : `${url}: ${message}`;
  }
}
