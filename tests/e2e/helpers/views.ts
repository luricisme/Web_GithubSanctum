// The inbox views: the seven of specs/002-design-foundation/contracts/inbox-states.md, the
// service-down state and the three notices of specs/003-github-connection-inbox.
export type View = {
  name: string;
  path: string;
  // Hairline figures expected on the view (constitution V: empty states only).
  figures: 0 | 1;
};

export const VIEWS: readonly View[] = [
  { name: "ready", path: "/", figures: 0 },
  { name: "loading", path: "/?state=loading", figures: 0 },
  { name: "empty-none", path: "/?state=empty-none", figures: 1 },
  { name: "empty-hidden", path: "/?state=empty-hidden", figures: 1 },
  { name: "empty-unconnected", path: "/?state=empty-unconnected", figures: 1 },
  { name: "empty-no-match", path: "/?state=empty-no-match", figures: 1 },
  { name: "failed", path: "/?state=failed", figures: 0 },
  { name: "service-down", path: "/?state=service-down", figures: 0 },
  { name: "notice-out-of-date", path: "/?notice=out_of_date", figures: 0 },
  { name: "notice-partial", path: "/?notice=partial", figures: 0 },
  { name: "notice-rate-limited", path: "/?notice=rate_limited", figures: 0 },
];

export const SCHEMES = ["light", "dark"] as const;
