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

export type PrView = View & {
  // Whether the page has its own visual baseline (the others are only checked for a11y and width).
  visual: boolean;
};

// The PR pages (specs/004-pr-detail-readonly): no Hairline figure on any of them. F1 is mine with
// threads in every state, F2 a fork PR awaiting my review, F3 hostile text.
export const PR_VIEWS: readonly PrView[] = [
  {
    name: "pr-conversation",
    path: "/pr/lumen-works/billing-api/482",
    figures: 0,
    visual: true,
  },
  {
    name: "pr-hostile",
    path: "/pr/lumen-works/web-app/479",
    figures: 0,
    visual: true,
  },
  { name: "pr-invalid", path: "/pr/x/y/z", figures: 0, visual: true },
  // F4 is merged since the last fetch and F5 does not exist: both are messages with no content.
  {
    name: "pr-not-tracked",
    path: "/pr/harbor-co/atlas/475",
    figures: 0,
    visual: true,
  },
  {
    name: "pr-not-found",
    path: "/pr/harbor-co/atlas/9999",
    figures: 0,
    visual: true,
  },
  {
    name: "pr-conversation-f2",
    path: "/pr/lumen-works/web-app/1207",
    figures: 0,
    visual: false,
  },
  {
    name: "pr-files-unified",
    path: "/pr/lumen-works/billing-api/482?tab=files",
    figures: 0,
    visual: true,
  },
  {
    name: "pr-files-f2",
    path: "/pr/lumen-works/web-app/1207?tab=files",
    figures: 0,
    visual: false,
  },
  // `layout=split` shows the split diff for this address only, without saving the choice.
  {
    name: "pr-files-split",
    path: "/pr/lumen-works/web-app/1207?tab=files&layout=split",
    figures: 0,
    visual: true,
  },
  // Feature 007: drafts kept read-only after their PR closed; the seeded stack has none, so this is
  // the empty message. The page with a draft is in a11y.spec.ts and visual-review.spec.ts.
  { name: "drafts-empty", path: "/drafts", figures: 0, visual: true },
  // Feature 010: the seeded stack has no writes, so this is the empty message. The page with entries
  // is in activity.spec.ts.
  { name: "activity-empty", path: "/activity", figures: 0, visual: true },
];
