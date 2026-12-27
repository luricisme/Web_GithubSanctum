// The PR pages the Hallmark gate renders: the Conversation of F1 (mine, threads and reviews), the
// hostile F3, an address that is not a pull request, F4 (merged) and F5 (not found), the
// Conversation of F2 (a fork PR) and the
// Files changed view of F1 and F2 (specs/004-pr-detail-readonly/contracts/ci-checks.md).
// tests/unit/tooling.test.ts checks this list against tests/e2e/helpers/views.ts.
export const PR_PAGES = [
  "/pr/lumen-works/billing-api/482",
  "/pr/lumen-works/web-app/479",
  "/pr/x/y/z",
  "/pr/harbor-co/atlas/475",
  "/pr/harbor-co/atlas/9999",
  "/pr/lumen-works/web-app/1207",
  "/pr/lumen-works/billing-api/482?tab=files",
  "/pr/lumen-works/web-app/1207?tab=files",
  "/pr/lumen-works/web-app/1207?tab=files&layout=split",
  // Feature 007: the drafts kept read-only after their pull request closed (empty on the seeded stack).
  "/drafts",
  "/activity",
];
