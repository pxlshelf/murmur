import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findLeaks, serverEnvNames } from "./check-client-bundle.mjs";

describe("TST-150 client bundle check", () => {
  it("treats every .env.example name without NEXT_PUBLIC_ as server-only", () => {
    const names = serverEnvNames(readFileSync(".env.example", "utf8"));
    expect(names).toContain("SUPABASE_SECRET_KEY");
    expect(names).toContain("ANTHROPIC_API_KEY");
    expect(names.some((name) => name.startsWith("NEXT_PUBLIC_"))).toBe(false);
  });

  it("ignores comments and blank lines", () => {
    expect(serverEnvNames("# SECRET_IN_COMMENT=\n\nA_KEY=\r\nNEXT_PUBLIC_B=\n")).toEqual(["A_KEY"]);
  });

  it("reports each server name found in a client file", () => {
    const files = [
      { path: "chunk-1.js", text: 'fetch(x,{h:process.env.SUPABASE_SERVICE_ROLE_KEY})' },
      { path: "chunk-2.js", text: "NEXT_PUBLIC_SUPABASE_URL" },
    ];
    expect(findLeaks(files, ["SUPABASE_SERVICE_ROLE_KEY", "APP_BASE_URL"])).toEqual([
      { name: "SUPABASE_SERVICE_ROLE_KEY", path: "chunk-1.js" },
    ]);
  });
});
