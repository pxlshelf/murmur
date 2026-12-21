// GET /api/health's verdict (TST-070): down if the database doesn't answer; degraded if the
// watchdog hasn't finished ok in 15 minutes (operations.md "Watchdog silent"), since then nothing
// would alert on the jobs; else ok.
export type Health = 'ok' | 'degraded' | 'down';

const WATCHDOG_MAX_MS = 15 * 60_000;

export function health(dbUp: boolean, watchdogLastOk: string | null, now = Date.now()): Health {
  if (!dbUp) return 'down';
  return watchdogLastOk && now - Date.parse(watchdogLastOk) <= WATCHDOG_MAX_MS ? 'ok' : 'degraded';
}
