// The Setup pages the Hallmark gate renders (specs/003-github-connection-inbox/contracts/ci-checks.md).
// Each feature story adds its own section; tests/unit/tooling.test.ts checks this list against
// src/lib/settings/sections.ts so the gate cannot miss a page.
export const SETUP_PAGES = [
  "/setup/connections",
  "/setup/schedule",
  "/setup/repositories",
];
