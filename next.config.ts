import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Agent rules live in .claude/CLAUDE.md and .github/copilot-instructions.md (constitution IX).
  agentRules: false,
  // The server inside the desktop app (scripts/desktop-build.ts); `next start` cannot serve such a build.
  ...(process.env.SANCTUM_DESKTOP_BUILD === "1" && {
    output: "standalone",
    outputFileTracingRoot: import.meta.dirname,
  }),
  // The app has no sign-in and can write to GitHub: no page may put it in a frame (clickjacking).
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
