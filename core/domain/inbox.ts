// What the inbox shows (REQ-040): Act now and Review, ranked; FYI is out of the inbox but one
// switch away and counted. Filters live in the URL, so a view can be bookmarked.
import type {Bucket} from './score.ts';

export const inboxViews = {inbox: ['act_now', 'review'], fyi: ['fyi']} as const satisfies Record<string, readonly Bucket[]>;
export type InboxView = keyof typeof inboxViews;
export const PAGE_SIZE = 50;

export type InboxQuery = {topic: string | null; view: InboxView; page: number};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * The URL's ?topic, ?view and ?page, checked. Null when the address names a Topic that isn't
 * one of `topicIds` (deleted, or another workspace's): the caller sends the person to the plain inbox.
 */
export function parseInbox(params: Record<string, string | string[] | undefined>, topicIds: readonly string[]): InboxQuery | null {
  const topic = one(params.topic) || null;
  if (topic !== null && !topicIds.includes(topic)) return null;
  const view = one(params.view) === 'fyi' ? 'fyi' : 'inbox';
  const page = Number(one(params.page));
  return {topic, view, page: Number.isInteger(page) && page >= 1 ? page : 1};
}

/** The address of a view: unset parts left out, so the plain inbox is "/". */
export function inboxHref(q: InboxQuery): string {
  const p = new URLSearchParams();
  if (q.topic) p.set('topic', q.topic);
  if (q.view !== 'inbox') p.set('view', q.view);
  if (q.page > 1) p.set('page', String(q.page));
  const s = p.toString();
  return s ? `/?${s}` : '/';
}
