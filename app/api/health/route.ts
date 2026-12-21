import { connection } from "next/server";
import { projectRef } from "@/lib/server/project-ref";
import { http } from "@/core/http/client";
import { health } from "@/core/ops/health";

// GET /api/health: 200 `ok` or `degraded` (watchdog silent), 503 `down` if the database doesn't
// answer, plus which project this deployment uses (T-005: previews must say murmur-dev).
// shortcut: no per-job ages yet; the watchdog alerts on silent jobs instead.
export async function GET() {
  await connection(); // answer per request, never a build-time snapshot
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return Response.json({ status: "misconfigured" }, { status: 503 });
  }
  // A database round trip with the publishable key: watchdog_last_ok() is open to anon (migration *_watchdog.sql).
  const lastOk = await http(`${url}/rest/v1/rpc/watchdog_last_ok`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: "{}",
    timeoutMs: 3000,
  }).then(
    async (res) => (res.ok ? { up: true, at: (await res.json()) as string | null } : { up: false, at: null }),
    () => ({ up: false, at: null }),
  );
  const status = health(lastOk.up, lastOk.at);
  return Response.json({ status, project: projectRef(url) }, { status: status === "down" ? 503 : 200 });
}
