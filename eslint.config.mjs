import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const serverOnlyPatterns = [
  {
    group: ["@/server", "@/server/*", "**/server/db/*", "**/server/github/*"],
    message:
      "Server code is imported only by page.tsx, layout.tsx, actions.ts, *-actions.ts and route.ts under src/app.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Client code never loads server code (database, token, GitHub module). Entry points that run
    // only on the server (pages, layouts, server actions, route handlers) may import src/server;
    // everything else under src/app, all components and the shared lib may not.
    files: [
      "src/app/**/*.{ts,tsx}",
      "src/components/**/*.{ts,tsx}",
      "src/lib/**/*.{ts,tsx}",
    ],
    ignores: [
      "src/app/**/page.tsx",
      "src/app/**/layout.tsx",
      "src/app/**/actions.ts",
      // Feature 007: a second "use server" file beside the PR page (src/app/pr/review-actions.ts).
      "src/app/**/*-actions.ts",
      "src/app/**/route.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: serverOnlyPatterns }],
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
