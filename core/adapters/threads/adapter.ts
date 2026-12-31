// Threads: Meta's official keyword search (integrations.md "Threads", docs read 2026-12-28).
// Needs a Threads user token with threads_basic and threads_keyword_search. Until Meta approves
// threads_keyword_search, search finds only the token owner's own posts. The docs show no paging
// cursor for search, so it pages back in time with `until`, as Bluesky does.
import {http} from '../../http/client.ts';
import type {Json} from '../../database.types.ts';
import {rateLimitOf} from '../shared.ts';
import type {NormalisedPost, RawPayload, SourceAdapter} from '../types.ts';

export type ThreadsOptions = {
  /** A long-lived Threads user token. Sent in a header, never in the URL, so it can't reach logs or stored request keys. */
  token: string;
  baseUrl?: string;
  /** Per request (architecture.md default: 15 s). */
  timeoutMs?: number;
  /** First retry backoff; tests make it small. */
  baseDelayMs?: number;
};

const PAGE_SIZE = 100;
/** shortcut: each page is one of the 2,200 daily queries; 3 pages (about 300 posts) a term a run, raise it if busy Topics miss posts. */
const MAX_PAGES = 3;
const RETRIES = 2;
const FIELDS = 'id,text,media_type,permalink,shortcode,timestamp,username,is_reply,is_quote_post';

type Post = {id: string; timestamp: string; text?: string; permalink?: string; shortcode?: string; username?: string};
type Page = {data: Post[]};

function isPage(v: unknown): v is Page {
  const p = v as Page;
  return typeof p === 'object' && p !== null && Array.isArray(p.data);
}

/** Meta's reason for a refusal, from its {error: {message, code}} body; it never echoes the token. */
async function reasonOf(res: Response): Promise<string> {
  try {
    const e = ((await res.json()) as {error?: {message?: unknown; code?: unknown}}).error;
    return typeof e?.message === 'string' ? `: ${e.message.slice(0, 200)} (code ${String(e.code)})` : '';
  } catch {
    return '';
  }
}

const seconds = (ms: number) => String(Math.floor(ms / 1000));

/** The post's link. Meta leaves out `permalink` for copyrighted or flagged media; then it is built from the shortcode. */
function linkOf(p: Post): string | null {
  if (p.permalink) return p.permalink;
  return p.username && p.shortcode ? `https://www.threads.com/@${p.username}/post/${p.shortcode}` : null;
}

function toPost(p: Post): NormalisedPost | null {
  if (typeof p.id !== 'string' || Number.isNaN(Date.parse(p.timestamp))) throw new Error('threads: post shape changed');
  const url = linkOf(p);
  if (!url) return null; // nothing to link to, so nothing a user could open
  return {
    externalId: p.id,
    canonicalUrl: url,
    authorHandle: p.username ?? null,
    title: null,
    body: p.text || null, // plain text already
    publishedAt: new Date(Date.parse(p.timestamp)).toISOString(),
    language: null, // search results don't say
    engagement: {}, // search results carry no counts: Reach and Speed are "not available" (prd.md)
  };
}

export function createThreadsAdapter(opts: ThreadsOptions): SourceAdapter {
  const base = opts.baseUrl ?? 'https://graph.threads.com/v1.0/';
  const notYet = () => { throw new Error('threads: not built yet (no lookup by id; only search)'); };

  return {
    source: 'threads',

    async search(q, since, budget, signal) {
      const payloads: RawPayload[] = [];
      let newest = since.getTime();
      for (const term of q.terms) {
        let until: string | undefined;
        for (let n = 0; n < MAX_PAGES; n++) {
          if (!budget.take()) return {payloads};
          const url = new URL('keyword_search', base);
          url.searchParams.set('q', term);
          url.searchParams.set('search_type', 'RECENT');
          url.searchParams.set('since', seconds(since.getTime()));
          if (until) url.searchParams.set('until', until);
          url.searchParams.set('limit', String(PAGE_SIZE));
          url.searchParams.set('fields', FIELDS);
          const res = await http(url, {
            headers: {authorization: `Bearer ${opts.token}`},
            timeoutMs: opts.timeoutMs ?? 15_000, retries: RETRIES, baseDelayMs: opts.baseDelayMs, signal,
          });
          // shortcut: Meta doesn't document the over-limit answer; 429 is treated as the limit, anything else fails the pair. Check the first real one.
          if (res.status === 429) return {payloads, rateLimit: await rateLimitOf(res)};
          if (!res.ok) throw new Error(`threads: keyword_search answered ${res.status}${await reasonOf(res)}`);
          let body: unknown;
          try {
            body = await res.json();
          } catch {
            throw new Error('threads: keyword_search sent a body that is not JSON');
          }
          if (!isPage(body)) throw new Error('threads: keyword_search response shape changed');
          payloads.push({source: 'threads', requestKey: `keyword_search?${url.searchParams}`, fetchedAt: new Date().toISOString(), payload: body as Json});
          if (!body.data.length) break;
          const times = body.data.map((p) => Date.parse(p.timestamp));
          newest = Math.max(newest, ...times);
          const next = seconds(Math.min(...times));
          if (next === until || Number(next) <= since.getTime() / 1000) break; // no older post, or back at `since`
          until = next;
        }
      }
      return {payloads, cursor: new Date(newest).toISOString()};
    },

    refreshEngagement: notYet,
    checkDeleted: notYet,

    normalise(raw) {
      if (!isPage(raw.payload)) throw new Error('threads: payload shape changed');
      return raw.payload.data.map(toPost).filter((p): p is NormalisedPost => p !== null);
    },
  };
}
