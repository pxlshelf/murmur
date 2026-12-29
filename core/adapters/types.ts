// The one interface every source implements (architecture.md "Source adapters", ADR-011).
// Web APIs only: Edge Functions import core/ directly, so imports carry their .ts extension.
import type {Json} from '../database.types.ts';

/** Same list as the source checks in the content schema migration (threads: *_threads_source.sql). */
export type SourceId = 'hn' | 'rss' | 'youtube' | 'bluesky' | 'reddit' | 'threads';
export type ExternalId = string;

/** A feed and what it sent last time, for a conditional request (RFC 9110). */
export type Feed = {url: string; etag?: string | null; lastModified?: string | null};

/**
 * What to look for. The pipeline builds it from a Topic's keywords and competitors, and for RSS
 * from the topic_sources row (feed URL, stored ETag and Last-Modified).
 */
export type TopicQuery = {terms: readonly string[]; feed?: Feed};

/** Requests this run may still make. The adapter asks before every request and stops on false. */
export type RateBudget = {take(): boolean};

/** One response body, stored as-is in raw_payloads before anything reads it. */
export type RawPayload = {source: SourceId; requestKey: string; fetchedAt: string; payload: Json};

export type FetchResult = {
  payloads: RawPayload[];
  /**
   * An ISO time: the next run's `since`. Absent when this run stopped early (budget or rate
   * limit), or the source has none (RSS).
   */
  cursor?: string;
  /** Set when the source said "slow down"; the breaker opens on it (architecture.md). */
  rateLimit?: {retryAfterS?: number};
  /** RSS: what to send next time. Store on topic_sources (etag, last_modified). */
  validators?: {etag: string | null; lastModified: string | null};
};

export type DeletedResult = {deleted: ExternalId[]};

/** One post or comment, in the shape of the posts and post_engagement tables. */
export type NormalisedPost = {
  externalId: ExternalId;
  canonicalUrl: string;
  authorHandle: string | null;
  title: string | null;
  /** Plain text. Source HTML is stripped here; post text is never rendered as HTML. */
  body: string | null;
  publishedAt: string;
  /** As the source states it (an RSS channel's <language>, such as en-US); null when it doesn't say. */
  language: string | null;
  engagement: Partial<Record<'likes' | 'comments' | 'shares' | 'views', number>>;
};

export interface SourceAdapter {
  source: SourceId;
  search(q: TopicQuery, since: Date, budget: RateBudget, signal: AbortSignal): Promise<FetchResult>;
  refreshEngagement(ids: ExternalId[], signal: AbortSignal): Promise<FetchResult>;
  checkDeleted(ids: ExternalId[], signal: AbortSignal): Promise<DeletedResult>;
  /** Pure: no network, no clock. Throws when the payload's shape is not the one recorded. */
  normalise(raw: RawPayload): NormalisedPost[];
}
