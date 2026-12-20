// Normalise (REQ-026): an adapter's posts in the shape store_fetch takes. The adapter already
// made plain text, the author, the time and engagement; the canonical URL rule lives here, once.
import type {NormalisedPost} from '../adapters/types.ts';

/** Query keys that only say where a click came from. Removing them lets the same link dedupe. */
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|_hsenc|_hsmi)$/i;

/** One spelling per link: no fragment, tracking keys, `www.`, default port or trailing slash; keys sorted. */
export function canonicalUrl(href: string): string {
  const url = new URL(href);
  url.hash = '';
  url.hostname = url.hostname.replace(/^www\./, '');
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
  return url.href.replace(/\?$/, '');
}

export type PostRow = {
  external_id: string; canonical_url: string; author_handle: string | null; title: string | null;
  body: string | null; published_at: string; language: string | null;
  likes: number | null; comments: number | null; shares: number | null; views: number | null;
};

export function toPostRows(posts: NormalisedPost[]): PostRow[] {
  return posts.map((p) => ({
    external_id: p.externalId, canonical_url: canonicalUrl(p.canonicalUrl), author_handle: p.authorHandle,
    title: p.title, body: p.body, published_at: p.publishedAt, language: p.language,
    likes: p.engagement.likes ?? null, comments: p.engagement.comments ?? null,
    shares: p.engagement.shares ?? null, views: p.engagement.views ?? null,
  }));
}
