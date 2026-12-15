// Limits and closed lists of the review flow (specs/007-ai-review-line-comments/research.md R18).
// Pure: importable from the browser, the server and tests.

export const MAX_INSTRUCTION = 1000;
/** GitHub allows 65,536 characters in a review comment; the suggestion block counts toward it. */
export const MAX_COMMENT = 60_000;
export const MAX_SUMMARY = 20_000;
export const MAX_SCOPE_FILES = 500;
/** The diff text of one batch (research R3) and the most batches a run starts. */
export const BATCH_DIFF_CHARS = 500_000;
export const MAX_BATCHES = 40;
export const POLL_MS = 1500;
export const CLOSED_DRAFT_DAYS = 30;

export const VERDICTS = ["COMMENT", "APPROVE", "REQUEST_CHANGES"] as const;
export type Verdict = (typeof VERDICTS)[number];
/** The one place to change when the Defaults section of Setup gets a feature (research R17). */
export const DEFAULT_VERDICT: Verdict = "COMMENT";

export const VERDICT_LABELS: Record<Verdict, string> = {
  COMMENT: "Comment",
  APPROVE: "Approve",
  REQUEST_CHANGES: "Request changes",
};

export const DELETE_REASONS = [
  "wrong",
  "not_relevant",
  "duplicate",
  "too_minor",
] as const;
export type DeleteReason = (typeof DELETE_REASONS)[number];

export const DELETE_REASON_LABELS: Record<DeleteReason, string> = {
  wrong: "Wrong",
  not_relevant: "Not relevant",
  duplicate: "Duplicate",
  too_minor: "Too minor",
};

export const COMMENT_SOURCES = ["ai", "mine", "github_pending"] as const;
export type CommentSource = (typeof COMMENT_SOURCES)[number];

export const SOURCE_LABELS: Record<CommentSource, string> = {
  ai: "AI suggestion",
  mine: "My comment",
  github_pending: "From GitHub pending review",
};

export const DRAFT_MODES = ["review", "self"] as const;
export type DraftMode = (typeof DRAFT_MODES)[number];
