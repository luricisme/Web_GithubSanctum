// The Setup pages the Hallmark gate renders (specs/003-github-connection-inbox/contracts/ci-checks.md).
// Each feature story adds its own section; tests/unit/tooling.test.ts checks this list against
// src/lib/settings/sections.ts so the gate cannot miss a page.
export const SETUP_PAGES = [
  "/setup/connections",
  "/setup/schedule",
  "/setup/repositories",
  "/setup/rule-sets",
  "/setup/models",
  "/setup/defaults",
];

// Setup pages that are not sections of their own: the rule set editor (feature 006). The seed of the
// fixture stack always creates rule set 1, so this address is stable. The gate and the page checks
// run these together with SETUP_PAGES.
export const SETUP_EXTRA_PAGES = ["/setup/rule-sets/1"];
