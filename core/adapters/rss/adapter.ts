// RSS 2.0, RSS 1.0 and Atom feeds, with conditional requests; Google News search feeds behind the
// source.google_news_rss flag (OD-19). Facts and storage rules: integrations.md "Google News RSS
// and generic RSS". No XML library: core/ takes web APIs only (ADR-010), and feeds need few tags.
import {http} from '../../http/client.ts';
import type {Json} from '../../database.types.ts';
import type {SourceAdapter} from '../types.ts';
import {decodeEntities, htmlToText, httpUrl, rateLimitOf} from '../shared.ts';

export type RssOptions = {
  /** Runs before every request, redirects included; throws to refuse the URL. Production passes publicOnly. */
  guard: (url: URL) => Promise<void>;
  /** Per request (architecture.md default: 15 s). */
  timeoutMs?: number;
  /** First retry backoff; tests make it small. */
  baseDelayMs?: number;
};

const RETRIES = 2;
const MAX_REDIRECTS = 3;
const MAX_CHARS = 5_000_000;
const USER_AGENT = 'Murmur/0.1 (feed reader)';
const ROOT = /<(rss|feed|rdf:RDF)[\s>]/;

/** Google News search feed for a Topic's terms. */
export function googleNewsUrl(terms: readonly string[]): string {
  const q = terms.map((t) => (/\s/.test(t) ? `"${t}"` : t)).join(' OR ');
  // shortcut: US English edition only; make it a Topic setting when a workspace needs another.
  return `https://news.google.com/rss/search?${new URLSearchParams({q, hl: 'en-US', gl: 'US', ceid: 'US:en'})}`;
}

/** IP literals and names that point inside our own network. */
function isPrivateHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host.startsWith('[')) return /^\[(::1?|f[cd]|fe[89ab]|::ffff:)/i.test(host);
  const ip = host.split('.').map(Number);
  if (ip.length !== 4 || ip.some((n) => !Number.isInteger(n))) return false;
  const [a, b] = ip;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Looks up a host's addresses (A and AAAA); the runtime supplies it, since core/ takes web APIs only. */
export type Resolve = (host: string) => Promise<string[]>;

const PRIVATE = 'rss: feed url points at a private address';

/** Refuses a URL whose host is, or resolves to, an address inside our own network: feed URLs come from people. */
export function publicOnly(resolve: Resolve): RssOptions['guard'] {
  return async (url) => {
    const host = url.hostname;
    if (isPrivateHost(host)) throw new Error(PRIVATE);
    if (host.startsWith('[') || /^[\d.]+$/.test(host)) return; // an address already, checked above
    const addresses = await resolve(host);
    if (!addresses.length) throw new Error(`rss: ${host} has no address`);
    // shortcut: fetch looks the name up again, so a host that changes its answer in between (DNS rebinding) gets through; pin the checked address if that ever matters.
    if (addresses.some((a) => isPrivateHost(a.includes(':') ? `[${a}]` : a))) throw new Error(PRIVATE);
  };
}

/**
 * The URL to fetch for one topic_sources row: config {url} or {google_news: true}. Null while
 * Google News is off. Throws on a config a person could not have meant: the row is user input.
 */
export function feedUrl(config: Json, terms: readonly string[], googleNewsOn: boolean): string | null {
  const c = (typeof config === 'object' && config !== null && !Array.isArray(config) ? config : {}) as Record<string, Json>;
  if (c.google_news === true) return googleNewsOn ? googleNewsUrl(terms) : null;
  const url = typeof c.url === 'string' ? httpUrl(c.url) : null;
  if (!url) throw new Error('rss: config needs an http(s) url');
  // The resolved address is checked when the feed is fetched (publicOnly); this catches a written one early.
  if (isPrivateHost(new URL(url).hostname)) throw new Error(PRIVATE);
  return url;
}

const blocks = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, 'g')) ?? [];

/** The first of these child elements, as raw markup: CDATA unwrapped, or entities decoded. */
function child(block: string, ...names: string[]): string | null {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`));
    if (m) {
      const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
      return cdata ? cdata[1] : decodeEntities(m[1]);
    }
  }
  return null;
}

/** Atom: <link href> with rel="alternate" or no rel. */
function atomLink(block: string): string | null {
  for (const tag of block.match(/<link\b[^>]*>/g) ?? []) {
    const rel = tag.match(/\brel=["']([^"']*)["']/)?.[1];
    const href = tag.match(/\bhref=["']([^"']*)["']/)?.[1];
    if (href && (!rel || rel === 'alternate')) return decodeEntities(href);
  }
  return null;
}

const text = (s: string | null) => (s === null ? null : htmlToText(s) || null);

export function createRssAdapter(opts: RssOptions): SourceAdapter {
  return {
    source: 'rss',

    // `since` is not used: a feed is its own window, and the dedupe stage drops repeats.
    async search(q, _since, budget, signal) {
      const feed = q.feed;
      if (!feed) throw new Error('rss: the query has no feed');
      if (!budget.take()) return {payloads: []};
      const headers: Record<string, string> = {'user-agent': USER_AGENT};
      if (feed.etag) headers['if-none-match'] = feed.etag;
      if (feed.lastModified) headers['if-modified-since'] = feed.lastModified;
      // Redirects are followed by hand, so the guard sees every hop.
      let url = feed.url;
      let res: Response;
      for (let hop = 0; ; hop++) {
        await opts.guard(new URL(url));
        res = await http(url, {
          timeoutMs: opts.timeoutMs ?? 15_000, retries: RETRIES, baseDelayMs: opts.baseDelayMs, headers, signal, redirect: 'manual',
        });
        const location = res.status >= 300 && res.status < 400 && res.status !== 304 ? res.headers.get('location') : null;
        if (!location) break;
        await res.body?.cancel();
        const next = httpUrl(location, url);
        if (!next) throw new Error(`rss: ${feed.url} redirects to something that is not a web address`);
        if (hop >= MAX_REDIRECTS) throw new Error(`rss: ${feed.url} redirects more than ${MAX_REDIRECTS} times`);
        url = next;
      }
      if (res.status === 304) {
        await res.body?.cancel();
        return {payloads: []};
      }
      if (res.status === 429) return {payloads: [], rateLimit: await rateLimitOf(res)};
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error(`rss: ${feed.url} answered ${res.status}`);
      }
      const body = await res.text();
      if (body.length > MAX_CHARS) throw new Error(`rss: ${feed.url} is larger than 5 MB`);
      if (!ROOT.test(body)) throw new Error(`rss: ${feed.url} is not an RSS or Atom feed`);
      return {
        payloads: [{source: 'rss', requestKey: feed.url, fetchedAt: new Date().toISOString(), payload: body}],
        validators: {etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified')},
      };
    },

    // Feeds carry no engagement and no deletions (prd.md "Missing signals").
    async refreshEngagement() {
      return {payloads: []};
    },
    async checkDeleted() {
      return {deleted: []};
    },

    normalise(raw) {
      if (typeof raw.payload !== 'string' || !ROOT.test(raw.payload)) throw new Error('rss: payload shape changed');
      const xml = raw.payload;
      const atom = !/<(rss|rdf:RDF)[\s>]/.test(xml);
      // RSS: the channel's <language>; Atom: the feed's xml:lang.
      const language = (atom ? xml.match(/<feed\b[^>]*\bxml:lang=["']([^"']+)["']/)?.[1] : child(xml, 'language'))?.trim() || null;
      return blocks(xml, atom ? 'entry' : 'item').flatMap((item) => {
        const href = atom ? atomLink(item) : child(item, 'link');
        const url = href ? httpUrl(href, raw.requestKey) : null;
        // An item without a usable link can't be opened or deduplicated, so it is not a post.
        if (!url) return [];
        const date = Date.parse(child(item, 'pubDate', 'published', 'updated', 'dc:date') ?? '');
        const author = atom ? child(child(item, 'author') ?? '', 'name') : child(item, 'dc:creator', 'author', 'source');
        return [{
          externalId: url,
          canonicalUrl: url,
          authorHandle: text(author),
          title: text(child(item, 'title')),
          // Summary only, never full article text (integrations.md storage rule).
          body: text(child(item, 'description', 'summary')),
          // No date: when we first saw it is the best we know.
          publishedAt: new Date(Number.isNaN(date) ? raw.fetchedAt : date).toISOString(),
          language,
          engagement: {},
        }];
      });
    },
  };
}
