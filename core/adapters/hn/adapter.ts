// Hacker News: search and engagement from the Algolia HN API, deletions from the official
// Firebase API. Facts and their status: integrations.md "Hacker News".
import {http} from '../../http/client.ts';
import type {Json} from '../../database.types.ts';
import {htmlToText, httpUrl, rateLimitOf} from '../shared.ts';
import type {ExternalId, NormalisedPost, RawPayload, SourceAdapter} from '../types.ts';

export type HnOptions = {
  algoliaUrl?: string;
  firebaseUrl?: string;
  /** Per request (architecture.md default: 15 s). */
  timeoutMs?: number;
  /** First retry backoff; tests make it small. */
  baseDelayMs?: number;
};

const PAGE_SIZE = 100;
const RETRIES = 2;

type Hit = {
  objectID: string;
  created_at_i: number;
  _tags: string[];
  author?: string | null;
  title?: string | null;
  url?: string | null;
  story_text?: string | null;
  comment_text?: string | null;
  points?: number | null;
  num_comments?: number | null;
};

type Page = {hits: Hit[]; nbPages: number};

function isPage(v: unknown): v is Page {
  const p = v as Page;
  return typeof p === 'object' && p !== null && Array.isArray(p.hits) && typeof p.nbPages === 'number';
}

/** HN ids are integers; anything else would change the request, so refuse it. */
function hnId(id: ExternalId): string {
  if (!/^\d+$/.test(id)) throw new Error(`hn: not an item id: ${id}`);
  return id;
}

const itemUrl = (id: string) => `https://news.ycombinator.com/item?id=${id}`;

function toPost(h: Hit): NormalisedPost {
  if (typeof h.objectID !== 'string' || typeof h.created_at_i !== 'number' || !Array.isArray(h._tags)) {
    throw new Error('hn: hit shape changed');
  }
  const kind = h._tags.includes('story') ? 'story' : h._tags.includes('comment') ? 'comment' : null;
  if (!kind) throw new Error(`hn: unexpected item type in ${h.objectID}`);
  const html = kind === 'story' ? h.story_text : h.comment_text;
  const engagement: NormalisedPost['engagement'] = {};
  if (typeof h.points === 'number') engagement.likes = h.points;
  if (typeof h.num_comments === 'number') engagement.comments = h.num_comments;
  return {
    externalId: h.objectID,
    // Ask HN, Show HN text posts and comments have no link of their own.
    canonicalUrl: (h.url && httpUrl(h.url)) || itemUrl(h.objectID),
    authorHandle: h.author ?? null,
    title: kind === 'story' ? (h.title ?? null) : null,
    body: html ? htmlToText(html) : null,
    publishedAt: new Date(h.created_at_i * 1000).toISOString(),
    language: null, // HN doesn't say
    engagement,
  };
}

export function createHnAdapter(opts: HnOptions = {}): SourceAdapter {
  const algolia = opts.algoliaUrl ?? 'https://hn.algolia.com/api/v1/';
  const firebase = opts.firebaseUrl ?? 'https://hacker-news.firebaseio.com/v0/';
  const req = (signal: AbortSignal) => ({
    timeoutMs: opts.timeoutMs ?? 15_000, retries: RETRIES, baseDelayMs: opts.baseDelayMs, signal,
  });

  /** One Algolia page. Returns the payload, or a rate limit when the API said 429. */
  async function page(path: string, params: Record<string, string>, signal: AbortSignal) {
    const url = new URL(path, algolia);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await http(url, req(signal));
    if (res.status === 429) return {rateLimit: await rateLimitOf(res)};
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`hn: ${path} answered ${res.status}`);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new Error(`hn: ${path} sent a body that is not JSON`);
    }
    if (!isPage(body)) throw new Error(`hn: ${path} response shape changed`);
    const key = `${path}?${url.searchParams}`;
    const raw: RawPayload = {source: 'hn', requestKey: key, fetchedAt: new Date().toISOString(), payload: body as Json};
    return {raw, page: body};
  }

  return {
    source: 'hn',

    async search(q, since, budget, signal) {
      const payloads: RawPayload[] = [];
      const sinceS = Math.floor(since.getTime() / 1000);
      let newest = sinceS;
      for (const term of q.terms) {
        // shortcut: stops at the budget and Algolia's 1,000-hit page limit; a busy term in a long
        // window loses its oldest hits. Upgrade: split the window when T-019 measures this.
        for (let p = 0, pages = 1; p < pages; p++) {
          if (!budget.take()) return {payloads};
          const r = await page('search_by_date', {
            query: term,
            tags: '(story,comment)',
            numericFilters: `created_at_i>=${sinceS}`,
            hitsPerPage: String(PAGE_SIZE),
            page: String(p),
          }, signal);
          if ('rateLimit' in r) return {payloads, rateLimit: r.rateLimit};
          payloads.push(r.raw);
          pages = r.page.nbPages;
          for (const h of r.page.hits) if (h.created_at_i > newest) newest = h.created_at_i;
        }
      }
      return {payloads, cursor: new Date(newest * 1000).toISOString()};
    },

    async refreshEngagement(ids, signal) {
      const payloads: RawPayload[] = [];
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        const chunk = ids.slice(i, i + PAGE_SIZE);
        const r = await page('search', {
          filters: chunk.map((id) => `objectID:${hnId(id)}`).join(' OR '),
          hitsPerPage: String(PAGE_SIZE),
        }, signal);
        if ('rateLimit' in r) return {payloads, rateLimit: r.rateLimit};
        payloads.push(r.raw);
      }
      return {payloads};
    },

    async checkDeleted(ids, signal) {
      const deleted: ExternalId[] = [];
      for (const id of ids) {
        const res = await http(new URL(`item/${hnId(id)}.json`, firebase), req(signal));
        if (!res.ok) {
          await res.body?.cancel();
          throw new Error(`hn: item ${id} answered ${res.status}`);
        }
        const item = (await res.json()) as {deleted?: boolean; dead?: boolean} | null;
        // null: the item no longer exists. dead: killed by moderators or flags, hidden from readers.
        if (item === null || item.deleted || item.dead) deleted.push(id);
      }
      return {deleted};
    },

    normalise(raw) {
      if (!isPage(raw.payload)) throw new Error('hn: payload shape changed');
      return raw.payload.hits.map(toPost);
    },
  };
}
