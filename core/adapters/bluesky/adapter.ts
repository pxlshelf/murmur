// Bluesky: public post search and post lookup on the AppView, no account (integrations.md
// "Bluesky", checked 2026-12-27). Without an account the API refuses `cursor` (403), so search
// pages back in time with `until` instead.
import {http} from '../../http/client.ts';
import type {Json} from '../../database.types.ts';
import {rateLimitOf} from '../shared.ts';
import type {ExternalId, NormalisedPost, RawPayload, SourceAdapter} from '../types.ts';

export type BlueskyOptions = {
  baseUrl?: string;
  /** Per request (architecture.md default: 15 s). */
  timeoutMs?: number;
  /** First retry backoff; tests make it small. */
  baseDelayMs?: number;
};

const PAGE_SIZE = 100;
/** getPosts takes at most 25 URIs. */
const LOOKUP_SIZE = 25;
/** shortcut: a term with more than 5 pages (about 500 posts) since the last run loses its oldest; raise it if busy Topics miss posts. */
const MAX_PAGES = 5;
const RETRIES = 2;

type Post = {
  uri: string;
  indexedAt: string;
  author: {did: string; handle?: string};
  record: {text?: string; createdAt?: string; langs?: string[]};
  likeCount?: number;
  replyCount?: number;
  repostCount?: number;
  quoteCount?: number;
};
type Page = {posts: Post[]};

function isPage(v: unknown): v is Page {
  const p = v as Page;
  return typeof p === 'object' && p !== null && Array.isArray(p.posts);
}

/** A post URI is at://<did>/app.bsky.feed.post/<rkey>; anything else would change the request, so refuse it. */
const URI = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9._~:-]+)$/;
function postUri(id: ExternalId): RegExpExecArray {
  const m = URI.exec(id);
  if (!m) throw new Error(`bluesky: not a post URI: ${id}`);
  return m;
}

/** The time search filters and sorts on: the earlier of when it says it was written and when it was seen (a client can set createdAt to anything). */
function sortAt(p: Post): number {
  const seen = Date.parse(p.indexedAt);
  const said = Date.parse(p.record.createdAt ?? '');
  return Number.isNaN(said) ? seen : Math.min(said, seen);
}

/** Multi-word terms as a phrase; the gate still decides what matches. */
const query = (term: string) => (/\s/.test(term) ? `"${term.replaceAll('"', '')}"` : term);

function toPost(p: Post): NormalisedPost {
  if (typeof p.uri !== 'string' || typeof p.author?.did !== 'string' || typeof p.record !== 'object' || Number.isNaN(Date.parse(p.indexedAt))) {
    throw new Error('bluesky: post shape changed');
  }
  const [, did, rkey] = postUri(p.uri);
  const engagement: NormalisedPost['engagement'] = {};
  if (typeof p.likeCount === 'number') engagement.likes = p.likeCount;
  if (typeof p.replyCount === 'number') engagement.comments = p.replyCount;
  if (typeof p.repostCount === 'number') engagement.shares = p.repostCount + (p.quoteCount ?? 0);
  return {
    externalId: p.uri,
    canonicalUrl: `https://bsky.app/profile/${did}/post/${rkey}`,
    authorHandle: p.author.handle ?? null,
    title: null,
    body: p.record.text || null, // plain text already
    publishedAt: new Date(sortAt(p)).toISOString(),
    language: p.record.langs?.[0] ?? null,
    engagement,
  };
}

export function createBlueskyAdapter(opts: BlueskyOptions = {}): SourceAdapter {
  const base = opts.baseUrl ?? 'https://api.bsky.app/xrpc/';
  const req = (signal: AbortSignal) => ({
    timeoutMs: opts.timeoutMs ?? 15_000, retries: RETRIES, baseDelayMs: opts.baseDelayMs, signal,
  });

  /** One call. Returns the payload, or a rate limit when the API said 429. */
  async function call(method: string, params: [string, string][], signal: AbortSignal) {
    const url = new URL(method, base);
    for (const [k, v] of params) url.searchParams.append(k, v);
    const res = await http(url, req(signal));
    if (res.status === 429) return {rateLimit: await rateLimitOf(res)};
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`bluesky: ${method} answered ${res.status}`);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new Error(`bluesky: ${method} sent a body that is not JSON`);
    }
    if (!isPage(body)) throw new Error(`bluesky: ${method} response shape changed`);
    const raw: RawPayload = {source: 'bluesky', requestKey: `${method}?${url.searchParams}`, fetchedAt: new Date().toISOString(), payload: body as Json};
    return {raw, page: body};
  }

  async function lookup(ids: ExternalId[], signal: AbortSignal) {
    const out: {raw: RawPayload; page: Page}[] = [];
    for (let i = 0; i < ids.length; i += LOOKUP_SIZE) {
      const chunk = ids.slice(i, i + LOOKUP_SIZE).map((id) => (postUri(id), id));
      const r = await call('app.bsky.feed.getPosts', chunk.map((u) => ['uris', u]), signal);
      if ('rateLimit' in r) return {out, rateLimit: r.rateLimit};
      out.push(r);
    }
    return {out};
  }

  return {
    source: 'bluesky',

    async search(q, since, budget, signal) {
      const payloads: RawPayload[] = [];
      let newest = since.getTime();
      for (const term of q.terms) {
        let until: string | undefined;
        for (let p = 0; p < MAX_PAGES; p++) {
          if (!budget.take()) return {payloads};
          const params: [string, string][] = [['q', query(term)], ['sort', 'latest'], ['limit', String(PAGE_SIZE)], ['since', since.toISOString()]];
          if (until) params.push(['until', until]);
          const r = await call('app.bsky.feed.searchPosts', params, signal);
          if ('rateLimit' in r) return {payloads, rateLimit: r.rateLimit};
          payloads.push(r.raw);
          if (!r.page.posts.length) break;
          const times = r.page.posts.map(sortAt);
          newest = Math.max(newest, ...times);
          // `until` is inclusive, so the next page repeats the oldest post; no older post means done.
          const next = new Date(Math.min(...times)).toISOString();
          if (next === until) break;
          until = next;
        }
      }
      return {payloads, cursor: new Date(newest).toISOString()};
    },

    async refreshEngagement(ids, signal) {
      const r = await lookup(ids, signal);
      return {payloads: r.out.map((x) => x.raw), ...(r.rateLimit ? {rateLimit: r.rateLimit} : {})};
    },

    async checkDeleted(ids, signal) {
      const r = await lookup(ids, signal);
      if (r.rateLimit) throw new Error('bluesky: rate limited while checking deletions');
      // getPosts leaves out posts that are gone (deleted, or taken down).
      const live = new Set(r.out.flatMap((x) => x.page.posts.map((p) => p.uri)));
      return {deleted: ids.filter((id) => !live.has(id))};
    },

    normalise(raw) {
      if (!isPage(raw.payload)) throw new Error('bluesky: payload shape changed');
      return raw.payload.posts.map(toPost);
    },
  };
}
