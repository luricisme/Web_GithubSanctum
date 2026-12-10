import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Pages and components never load server code: keeps the page independent of the
    // database (FR-008a) and the GitHub module server-only. Route handlers may import it.
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/**/route.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/server",
                "@/server/*",
                "**/server/db/*",
                "**/server/github/*",
              ],
              message:
                "Only route handlers (route.ts) may import from src/server.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "drizzle/**",
    "playwright-report/**",
    "test-results/**",
    ".lighthouseci/**",
    ".claude/**",
    ".specify/**",
    // Vendored Hairline engine, unchanged (MIT).
    "src/components/illustrations/hairline-kernel.js",
  ]),
]);

export default eslintConfig;
