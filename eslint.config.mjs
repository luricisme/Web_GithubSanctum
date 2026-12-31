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

// The desktop shell (feature 014) runs in another process. It and the web app share only
// src/lib/desktop; a relative path out of src/ or an @/ path is how either would reach the other.
const desktopPattern = {
  regex: "^(\\.\\./)+desktop/",
  message:
    "The web app never imports the desktop shell. Shared code is in @/lib/desktop.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [desktopPattern] }],
    },
  },
  {
    files: ["desktop/**/*.{ts,mts,js,mjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^@/(?!lib/desktop/)|(^|/)src/(?!lib/desktop/)",
              message:
                "desktop/ imports only src/lib/desktop from the web app.",
            },
          ],
        },
      ],
    },
  },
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
      "no-restricted-imports": [
        "error",
        { patterns: [...serverOnlyPatterns, desktopPattern] },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "desktop/dist/**",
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
