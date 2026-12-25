// What a valid Topic is (REQ-010), defined once. The form and anything else that saves a Topic
// call parseTopic. Terms compare the way the gate matches them (case and accents ignored).
import {fold} from './gate.ts';

export const topicKinds = ['brand', 'niche', 'client_hunting'] as const;
export type TopicKind = (typeof topicKinds)[number];

export type TopicInput = {kind: string; name: string; keywords: string; excludes: string; competitors: string};
export type Topic = {kind: TopicKind; name: string; keywords: string[]; excludes: string[]; competitors: string[]};
export type TopicErrors = Partial<Record<keyof TopicInput, string>>;

const LIMITS = {keywords: [1, 20], excludes: [0, 50], competitors: [0, 20]} as const;
const TERM_MAX = 100;
const NAME_MAX = 80;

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

export function parseTopic(input: TopicInput): {topic: Topic} | {errors: TopicErrors} {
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

  if (Object.keys(errors).length) return {errors};
  return {topic: {kind: input.kind as TopicKind, name, ...terms}};
}
