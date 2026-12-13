import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts", "tests/contract/**/*.test.ts"],
          environment: "node",
          setupFiles: ["tests/support/msw-server.ts"],
        },
      },
      {
        // Feature 005: real git against temporary repositories and a stand-in copilot. No database,
        // no network, no sign-in (specs/005-copilot-cli-spike/contracts/proof-commands.md).
        test: {
          name: "ai",
          include: ["tests/ai/**/*.test.ts"],
          environment: "node",
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/integration/global-setup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
        },
      },
    ],
  },
});
