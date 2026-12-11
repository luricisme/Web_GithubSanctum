// The inbox views the Hallmark gate renders: `/` and the six forced-state addresses
// (specs/002-design-foundation/contracts/inbox-states.md). tests/unit/tooling.test.ts checks this
// list against tests/e2e/helpers/views.ts, so the two cannot drift.
export const PAGES = [
  "/",
  "/?state=loading",
  "/?state=empty-none",
  "/?state=empty-hidden",
  "/?state=empty-unconnected",
  "/?state=empty-no-match",
  "/?state=failed",
  "/?state=service-down",
  "/?notice=out_of_date",
  "/?notice=partial",
  "/?notice=rate_limited",
];
