// What a valid Topic is (REQ-010), defined once. The form and anything else that saves a Topic
// call parseTopic. Terms compare the way the gate matches them (case and accents ignored).
import {httpUrl} from '../adapters/shared.ts';
import type {Json} from '../database.types.ts';
import {fold} from './gate.ts';

export const topicKinds = ['brand', 'niche', 'client_hunting'] as const;
export type TopicKind = (typeof topicKinds)[number];

/** The form as typed. hn, bluesky, threads: collect from Hacker News, Bluesky, Threads; feeds: RSS feed URLs, commas or spaces between them (REQ-013). */
export type TopicInput = {kind: string; name: string; keywords: string; excludes: string; competitors: string; hn: boolean; bluesky: boolean; threads: boolean; feeds: string};
export type Topic = {kind: TopicKind; name: string; keywords: string[]; excludes: string[]; competitors: string[]};
export type Sources = {hn: boolean; bluesky: boolean; threads: boolean; feeds: string[]};

/** What an rss topic_sources row reads: {url} gives the URL, {google_news: true} gives 'google_news', anything else null. */
export function rssFeed(config: Json): string | null {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return null;
  if (config.google_news === true) return 'google_news';
  return typeof config.url === 'string' ? config.url : null;
}
export type TopicErrors = Partial<Record<keyof TopicInput, string>>;

const LIMITS = {keywords: [1, 20], excludes: [0, 50], competitors: [0, 20]} as const;
const TERM_MAX = 100;
const NAME_MAX = 80;
// shortcut: 10 feeds per Topic keeps a collect run inside its RSS budget (100 fetches); raise with the budget.
const FEEDS_MAX = 10;

/** Terms typed with commas or new lines between them; blanks dropped, repeats (by the gate's rule) dropped. */
export function splitTerms(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/[,\n]/).map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => {
    const key = fold(t);
    if (!t || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseTopic(input: TopicInput): {topic: Topic; sources: Sources} | {errors: TopicErrors} {
  const errors: TopicErrors = {};
  const name = input.name.trim();
  if (!name) errors.name = 'Give the Topic a name';
  else if (name.length > NAME_MAX) errors.name = `Keep the name to ${NAME_MAX} characters`;
  if (!(topicKinds as readonly string[]).includes(input.kind)) errors.kind = 'Choose what kind of Topic this is';

  const terms = {keywords: splitTerms(input.keywords), excludes: splitTerms(input.excludes), competitors: splitTerms(input.competitors)};
  for (const field of ['keywords', 'excludes', 'competitors'] as const) {
    const [min, max] = LIMITS[field];
    const long = terms[field].find((t) => t.length > TERM_MAX);
    if (terms[field].length < min) errors[field] = 'Add at least one keyword';
    else if (terms[field].length > max) errors[field] = `Use at most ${max}`;
    else if (long) errors[field] = `"${long.slice(0, 20)}…" is over ${TERM_MAX} characters`;
  }
  const excluded = new Set(terms.excludes.map(fold));
  const clash = terms.keywords.find((k) => excluded.has(fold(k)));
  if (clash && !errors.keywords) errors.keywords = `"${clash}" is also an exclude word, so it could never match`;

  const typed = input.feeds.split(/[\s,]+/).filter(Boolean);
  const bad = typed.find((t) => !httpUrl(t));
  const feeds = [...new Set(typed.map((t) => httpUrl(t) ?? ''))];
  if (bad) errors.feeds = `"${bad.slice(0, 40)}" isn't a web address: start it with https://`;
  else if (feeds.length > FEEDS_MAX) errors.feeds = `Use at most ${FEEDS_MAX} feeds`;
  else if (!input.hn && !input.bluesky && !input.threads && !feeds.length) errors.feeds = 'Choose Hacker News, Bluesky or Threads, or add a feed, or the Topic collects nothing';

  if (Object.keys(errors).length) return {errors};
  return {topic: {kind: input.kind as TopicKind, name, ...terms}, sources: {hn: input.hn, bluesky: input.bluesky, threads: input.threads, feeds}};
}
