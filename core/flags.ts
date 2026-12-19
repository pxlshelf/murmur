// Feature flags (REQ-115, docs/releases.md#feature-flags). Reads every flag in one call and keeps
// them for ttlMs, so a flip reaches a running server within that time and the next job run at once
// (a job creates its own reader). A flag with no row returns null: the caller decides what "unset" means.
import type {Json} from './database.types.ts';
import {restClient} from './rest.ts';

export type FlagRow = {key: string; workspace_id: string | null; enabled: boolean; value: Json};
export type Flag = {enabled: boolean; value: Json};

export function createFlags(load: () => Promise<FlagRow[]>, ttlMs = 30_000, now = Date.now) {
  let rows: FlagRow[] = [];
  let loadedAt = -Infinity;
  return async function flag(key: string, workspaceId?: string): Promise<Flag | null> {
    if (now() - loadedAt >= ttlMs) {
      rows = await load();
      loadedAt = now();
    }
    const row = rows.find(r => r.key === key && workspaceId !== undefined && r.workspace_id === workspaceId)
      ?? rows.find(r => r.key === key && r.workspace_id === null);
    return row ? {enabled: row.enabled, value: row.value} : null;
  };
}

// shortcut: loads all flags at once; fine for tens of rows, page or filter if it grows past ~1000.
export function restFlagLoader(supabaseUrl: string, secretKey: string): () => Promise<FlagRow[]> {
  const rest = restClient(supabaseUrl, secretKey);
  return async () => (await (await rest('feature_flags?select=key,workspace_id,enabled,value')).json()) as FlagRow[];
}
