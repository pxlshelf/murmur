// The gate step of `process` (T-022): deduped posts × live Topics → matches. The rules are
// core/domain/gate.ts; this file adds which Topics may see a post at all: only those that collect
// from the post's source, and for RSS only from the feed that fetched it.
import type {Json} from '../database.types.ts';
import {feedUrl} from '../adapters/rss/adapter.ts';
import {gate, type GateTopic} from '../domain/gate.ts';

export type PostToGate = {id: string; source: string; title: string | null; body: string | null; feed: string | null};
export type TopicToGate = GateTopic & {
  id: string; workspace_id: string;
  topic_sources: {source: string; config: Json; enabled: boolean}[];
};
export type Match = {post_id: string; topic_id: string; workspace_id: string};

/** Where a Topic collects from: its sources, and for RSS the exact feed URLs. */
function reach(t: TopicToGate) {
  const terms = [...t.keywords, ...t.competitors];
  const on = t.topic_sources.filter((s) => s.enabled);
  const feeds = new Set<string>();
  for (const s of on.filter((x) => x.source === 'rss')) {
    try {
      // Google News counts as on here: if its flag is off, collect fetched none of its posts.
      const url = feedUrl(s.config, terms, true);
      if (url) feeds.add(url);
    } catch {
      // A bad config collects nothing, so nothing can come from it; collect reports it.
    }
  }
  return {sources: new Set(on.map((s) => s.source)), feeds};
}

export function matchBatch(posts: PostToGate[], topics: TopicToGate[]): Match[] {
  const reached = topics.map((t) => ({t, ...reach(t)}));
  const matches: Match[] = [];
  for (const p of posts) {
    for (const {t, sources, feeds} of reached) {
      if (!sources.has(p.source)) continue;
      if (p.source === 'rss' && !(p.feed && feeds.has(p.feed))) continue;
      if (gate(t, p)) matches.push({post_id: p.id, topic_id: t.id, workspace_id: t.workspace_id});
    }
  }
  return matches;
}
