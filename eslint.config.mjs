import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // NFR-013: every network call goes through core/http, which requires a timeout.
  {
    files: ["app/**", "core/**", "lib/**", "supabase/functions/**", "proxy.ts"],
    ignores: ["core/http/client.ts", "**/*.test.ts", "core/local-stack.ts"],
    rules: {
      "no-restricted-globals": ["error", { name: "fetch", message: "Use http() from core/http/client: it requires a timeout (NFR-013)." }],
    },
  },
  // Edge Functions run core/ in Deno, which needs the file ending on every relative import
  // (Deploy database run #19 failed on one without it).
  {
    files: ["core/**/*.ts", "supabase/functions/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "ImportDeclaration[source.value=/^\\.\\.?\\/.*(?<!\\.ts)$/]",
        message: "Add .ts to relative imports: Edge Functions load core/ in Deno.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Quartz (layer 1) is installed, never edited; quartz.eslint.config.mjs holds it to its own rules.
    "components/quartz/**",
    "lib/quartz/**",
    "quartz.eslint.config.mjs",
  ]),
]);

export default eslintConfig;
