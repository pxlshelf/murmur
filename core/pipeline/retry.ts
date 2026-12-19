// When a failed item is tried again (architecture.md "One run at a time, leases and retries").
// Defined once here for every job.

/** Tries before an item becomes a dead letter. */
export const MAX_ATTEMPTS = {collect: 6} as const;

/** min(2^attempts × 30 s, 1 h) × a random factor from 0.5 to 1.5, in ms. */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  return Math.min(2 ** attempts * 30_000, 3_600_000) * (0.5 + random());
}
