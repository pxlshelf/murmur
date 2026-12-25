// Scoring v1 (REQ-030, REQ-031), defined once. Source of truth: docs/prd.md "Scoring specification".
// Pure: the caller supplies the gate match, the percentiles and the AI label (or null for rules only).
import {gate, type GateMatch, type GatePost} from './gate.ts';
import type {TopicKind} from './topic.ts';

export const SCORING_VERSION = 'v1';

export const intents = ['complaint', 'churn_risk', 'buying', 'hiring', 'praise'] as const;
export type Intent = (typeof intents)[number];
export const buckets = ['act_now', 'review', 'fyi'] as const;
export type Bucket = (typeof buckets)[number];

export const signals = ['relevance', 'reach', 'speed', 'intent', 'sentiment', 'source'] as const;
export type Signal = (typeof signals)[number];

export const weights: Record<TopicKind, Record<Signal, number>> = {
  brand: {relevance: 25, reach: 20, speed: 20, intent: 20, sentiment: 10, source: 5},
  niche: {relevance: 25, reach: 20, speed: 20, intent: 20, sentiment: 10, source: 5},
  client_hunting: {relevance: 25, reach: 5, speed: 25, intent: 35, sentiment: 5, source: 5},
};

export const sourcePrior = {news: 1, hn: 0.8, reddit: 0.8, youtube: 0.6, bluesky: 0.6, blog: 0.4} as const;
export type SourcePrior = keyof typeof sourcePrior;

const intentValue: Record<Intent, Record<TopicKind, number>> = {
  churn_risk: {brand: 1, niche: 0.6, client_hunting: 0.3},
  complaint: {brand: 0.9, niche: 0.6, client_hunting: 0.4},
  buying: {brand: 0.7, niche: 0.7, client_hunting: 1},
  hiring: {brand: 0.2, niche: 0.5, client_hunting: 1},
  praise: {brand: 0.5, niche: 0.4, client_hunting: 0.1},
};

// shortcut: the spec's four example phrases for every kind; per-kind lists are [OPEN] OD-21, tune on the evaluation set.
const intentPhrases = ['looking for', 'recommend', 'hiring', 'switching from'];

export type Label = {intent: Intent | null; sentiment: number; aboutTopic: boolean};
export type ScoreInput = {
  kind: TopicKind;
  source: SourcePrior;
  match: GateMatch;
  post: GatePost;
  ageHours: number;
  replies: number | null;
  /** Percentile 0–1 of engagement among the source's posts; null when not available. */
  reach: number | null;
  /** Percentile 0–1 of velocity among posts of similar age (Brand, Niche); null when not available. */
  speed: number | null;
  /** The AI label; null scores rules only. */
  label: Label | null;
};
export type SignalResult = {available: boolean; value: number; points: number};
export type Score = {total: number; bucket: Bucket; rulesOnly: boolean; signals: Record<Signal, SignalResult>};

export const bucketOf = (total: number): Bucket => (total >= 75 ? 'act_now' : total >= 50 ? 'review' : 'fyi');

const replyFactor = (replies: number | null) => (replies === null || replies <= 2 ? 1 : replies <= 10 ? 0.7 : 0.4);

export function score(input: ScoreInput): Score {
  const {kind, match, label} = input;
  const relevance = (match.kind === 'competitor' ? 0.6 : match.inTitle ? 1 : 0.7) * (label && !label.aboutTopic ? 0.3 : 1);
  const intent = label
    ? (label.intent ? intentValue[label.intent][kind] : 0)
    : gate({keywords: intentPhrases, excludes: [], competitors: []}, input.post) ? 0.5 : 0;
  const speed = kind === 'client_hunting' ? Math.max(0, 1 - input.ageHours / 24) * replyFactor(input.replies) : input.speed;
  const values: Record<Signal, number | null> = {
    relevance,
    reach: input.reach,
    speed,
    intent,
    sentiment: label ? Math.abs(label.sentiment) : null,
    source: sourcePrior[input.source],
  };
  const w = weights[kind];
  const out = {} as Record<Signal, SignalResult>;
  let points = 0;
  let available = 0;
  for (const s of signals) {
    const v = values[s];
    out[s] = v === null ? {available: false, value: 0, points: 0} : {available: true, value: v, points: w[s] * v};
    if (v !== null) { points += w[s] * v; available += w[s]; }
  }
  // Missing signals are left out and the rest renormalised (prd.md "Missing signals").
  const total = Math.round((100 * points) / available);
  return {total, bucket: bucketOf(total), rulesOnly: !label, signals: out};
}
