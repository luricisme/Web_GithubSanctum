import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets the suite run beside an app that already uses 3000 (never reuse that one: it has real data).
const port = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  // No platform segment: one baseline per width, generated in the pinned Playwright image.
  snapshotPathTemplate:
    "{testDir}/{testFileName}-snapshots/{arg}-{projectName}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: 0,
      animations: "disabled",
      caret: "hide",
    },
  },
  projects: [375, 768, 1280].map((width) => ({
    name: `w${width}`,
    use: { ...devices["Desktop Chrome"], viewport: { width, height: 800 } },
  })),
  // The production build behind the fixture stack (a local fixture GitHub server and a database of
  // its own), never the dev server and never the real GitHub API. No credentials are passed.
  webServer: {
    command: "npm run stack:fixture",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
