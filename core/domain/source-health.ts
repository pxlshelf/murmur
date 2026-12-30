// What a user sees of a source (REQ-044, REQ-045, FEAT-013), defined once. The words and
// colours for each state are in components/murmur/meaning.ts.

export const sourceHealths = ['collecting', 'retrying', 'rate_limited', 'down', 'paused', 'not_started'] as const;
export type SourceHealth = (typeof sourceHealths)[number];

export const sourceLabel: Record<string, string> = {hn: 'Hacker News', rss: 'RSS', youtube: 'YouTube', bluesky: 'Bluesky', reddit: 'Reddit', threads: 'Threads'};

/** One Topic × source pair, as members may read it. */
export type PairFacts = {source: string; config: unknown; enabled: boolean; status: string; attempts: number; last_success_at: string | null};
/** A source's breaker, from source_status(). */
export type BreakerFacts = {source: string; breaker: string; since: string | null; rate_limited: boolean};

export function pairHealth(p: PairFacts, b: BreakerFacts | undefined): SourceHealth {
  if (!p.enabled) return 'paused';
  if (p.status === 'dead') return 'down';
  if (b && b.breaker !== 'closed') return b.rate_limited ? 'rate_limited' : 'down';
  if (p.attempts > 0) return 'retrying';
  return p.last_success_at ? 'collecting' : 'not_started';
}

/** "Hacker News", "Google News" or the feed's site. */
export function pairLabel(p: {source: string; config: unknown}): string {
  const c = (p.config && typeof p.config === 'object' && !Array.isArray(p.config) ? p.config : {}) as Record<string, unknown>;
  if (c.google_news === true) return 'Google News';
  if (typeof c.url === 'string' && URL.canParse(c.url)) return new URL(c.url).hostname;
  return sourceLabel[p.source] ?? p.source;
}

const TROUBLE = ['down', 'rate_limited', 'retrying'] as const;
export type Trouble = {label: string; health: (typeof TROUBLE)[number]; since: string | null};

/** What the degraded alert names (REQ-044): each source or feed in trouble, worst first, once. */
export function degraded(pairs: PairFacts[], breakers: BreakerFacts[]): Trouble[] {
  const worst = new Map<string, Trouble>();
  for (const p of pairs) {
    const b = breakers.find((x) => x.source === p.source);
    const health = pairHealth(p, b);
    const rank = TROUBLE.indexOf(health as Trouble['health']);
    if (rank < 0) continue;
    const label = pairLabel(p);
    const seen = worst.get(label);
    if (!seen || rank < TROUBLE.indexOf(seen.health)) {
      worst.set(label, {label, health: TROUBLE[rank], since: b && b.breaker !== 'closed' ? b.since : null});
    }
  }
  return [...worst.values()].sort((x, y) => TROUBLE.indexOf(x.health) - TROUBLE.indexOf(y.health) || x.label.localeCompare(y.label));
}

/** "just now", "3 minutes ago", "2 hours ago", "4 days ago". */
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  const rtf = new Intl.RelativeTimeFormat('en', {numeric: 'auto'});
  if (minutes < 1) return 'just now';
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  if (minutes < 48 * 60) return rtf.format(-Math.round(minutes / 60), 'hour');
  return rtf.format(-Math.round(minutes / 1440), 'day');
}
