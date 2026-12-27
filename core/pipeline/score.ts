// The score step of `process` (T-032): matched topic posts → scores, with the AI label when there is one (T-045). The rules are
// core/domain/score.ts; this file turns score_inputs rows into its input and a stored score.
import {gate} from '../domain/gate.ts';
import {SCORING_VERSION, score, type Label, type ScoreInput, type SourcePrior} from '../domain/score.ts';
import type {TopicKind} from '../domain/topic.ts';

export type ToScore = {
  id: string; kind: TopicKind; keywords: string[]; excludes: string[]; competitors: string[];
  source: string; news: boolean; title: string | null; body: string | null;
  age_hours: number; replies: number | null; reach: number | null; speed: number | null;
  /** The latest good AI label (core/ai/label.ts), or null: rules only. */
  label: Label | null;
};
export type ScoreRow = {
  topic_post_id: string; scoring_version: string; signals: object; inputs: object; inputs_hash: string;
  total: number; bucket: string; rules_only: boolean;
};

const prior = (r: ToScore): SourcePrior => (r.source === 'rss' ? (r.news ? 'news' : 'blog') : (r.source as SourcePrior));

async function sha256(s: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** One stored score per row; a row the gate no longer lets in (its Topic was edited) is unmatched instead. */
export async function scoreBatch(rows: ToScore[]): Promise<{scores: ScoreRow[]; unmatched: string[]}> {
  const out: ScoreRow[] = [];
  const unmatched: string[] = [];
  for (const r of rows) {
    const post = {title: r.title, body: r.body};
    const match = gate(r, post);
    if (!match) {
      unmatched.push(r.id);
      continue;
    }
    const input: ScoreInput = {
      kind: r.kind, source: prior(r), match, post, ageHours: r.age_hours, replies: r.replies,
      reach: r.reach, speed: r.speed, label: r.label,
    };
    const s = score(input);
    // The post text is hashed but not stored: it stays only in posts (deletion at source hides it).
    out.push({
      topic_post_id: r.id, scoring_version: SCORING_VERSION, signals: s.signals, inputs: {...input, post: undefined},
      inputs_hash: await sha256(JSON.stringify(input)), total: s.total, bucket: s.bucket, rules_only: s.rulesOnly,
    });
  }
  return {scores: out, unmatched};
}
