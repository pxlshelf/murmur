// The relevance gate (REQ-028), defined once: a post enters a Topic only if it matches at least
// one keyword or competitor and no exclude term. Matching ignores case and accents, and a term
// matches whole words only ("ai" is not in "said"); a phrase matches with any spaces between its
// words. Web APIs only (ADR-010).

export type GateTopic = {keywords: readonly string[]; excludes: readonly string[]; competitors: readonly string[]};
export type GatePost = {title: string | null; body: string | null};
/** What let the post in. Scoring's relevance signal reads it (prd.md "Relevance"). */
export type GateMatch = {term: string; kind: 'keyword' | 'competitor'; inTitle: boolean};

export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** null for a blank term. Word edges are letters and digits, so "next.js" and "c++" work. */
function pattern(term: string): RegExp | null {
  const words = fold(term).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.map(escape).join('\\s+')}(?![\\p{L}\\p{N}])`, 'u');
}

const found = (term: string, text: string) => pattern(term)?.test(text) ?? false;

/** The best match (a keyword in the title first, then in the body, then a competitor), or null. */
export function gate(topic: GateTopic, post: GatePost): GateMatch | null {
  const title = fold(post.title ?? '');
  const all = `${title}\n${fold(post.body ?? '')}`;
  if (topic.excludes.some((t) => found(t, all))) return null;
  for (const [kind, terms] of [['keyword', topic.keywords], ['competitor', topic.competitors]] as const) {
    const inTitle = terms.find((t) => found(t, title));
    if (inTitle) return {term: inTitle, kind, inTitle: true};
    const inBody = terms.find((t) => found(t, all));
    if (inBody) return {term: inBody, kind, inTitle: false};
  }
  return null;
}

/** How many of `posts` the terms let in, and the first `show` of them in the order given (REQ-012 preview). */
export function preview<P extends GatePost>(topic: GateTopic, posts: readonly P[], show = 5): {matched: number; examples: P[]} {
  const hits = posts.filter((p) => gate(topic, p));
  return {matched: hits.length, examples: hits.slice(0, show)};
}
