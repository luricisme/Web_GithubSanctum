import { z } from "zod";
import { CI_STATES, REVIEW_STATES } from "@/lib/inbox/schema";
import { errorCodeSchema } from "@/lib/inbox/messages";

// The view models of the PR detail page (specs/004-pr-detail-readonly/data-model.md, "View
// models"). Everything here is plain data: times are ISO strings so the same value is stored in
// the database, sent to the browser and compared on both sides.

const GITHUB_PREFIX = "https://github.com/";

/** A github.com address, or null for anything else (a comment with no safe URL has no link). */
const githubUrl = z
  .string()
  .nullable()
  .transform((url) => (url && url.startsWith(GITHUB_PREFIX) ? url : null));

const iso = z.iso.datetime();
const text = z.string();
const count = z.number().int().min(0);

export const VERDICTS = [
  "approved",
  "changes_requested",
  "commented",
  "dismissed",
] as const;

const commentEntry = z.object({
  kind: z.literal("comment"),
  id: z.string().min(1),
  author: z.string().min(1),
  createdAt: iso,
  body: text,
  bodyTruncated: z.boolean().default(false),
  url: githubUrl,
});

const reviewEntry = z.object({
  kind: z.literal("review"),
  id: z.string().min(1),
  author: z.string().min(1),
  submittedAt: iso,
  verdict: z.enum(VERDICTS),
  body: text,
  bodyTruncated: z.boolean().default(false),
  lineComments: count,
  url: githubUrl,
});

const commitEntry = z.object({
  kind: z.literal("commit"),
  id: z.string().min(1),
  oid: z.string().min(1),
  headline: text,
  author: z.string().min(1),
  authoredAt: iso,
  url: githubUrl,
});

export const timelineEntrySchema = z.discriminatedUnion("kind", [
  commentEntry,
  reviewEntry,
  commitEntry,
]);
export type TimelineEntry = z.infer<typeof timelineEntrySchema>;

export const FILE_CHANGE_TYPES = [
  "added",
  "modified",
  "deleted",
  "renamed",
] as const;

export const NO_DIFF_REASONS = [
  "binary_or_empty",
  "too_large",
  "not_stored",
  "renamed_only",
] as const;

export const changedFileSchema = z.object({
  path: z.string().min(1),
  previousPath: z.string().min(1).nullable(),
  changeType: z.enum(FILE_CHANGE_TYPES),
  additions: count,
  deletions: count,
  sha: z.string().min(1),
  diff: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("text"), patch: z.string() }),
    z.object({ kind: z.literal("none"), reason: z.enum(NO_DIFF_REASONS) }),
  ]),
});
export type ChangedFile = z.infer<typeof changedFileSchema>;

export const threadCommentSchema = z.object({
  id: z.string().min(1),
  author: z.string().min(1),
  createdAt: iso,
  body: text,
  url: githubUrl,
});
export type ThreadComment = z.infer<typeof threadCommentSchema>;

export const reviewThreadSchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  side: z.enum(["left", "right"]),
  // Current line (and start of a range); null when the thread is outdated.
  line: z.number().int().min(1).nullable(),
  startLine: z.number().int().min(1).nullable(),
  originalLine: z.number().int().min(1).nullable(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  resolvedBy: z.string().min(1).nullable(),
  diffHunk: text,
  comments: z.array(threadCommentSchema),
  // Above `comments.length` means GitHub has more than the 50 the app reads.
  commentsTotal: count,
});
export type ReviewThread = z.infer<typeof reviewThreadSchema>;

export type ThreadState = "outdated" | "resolved" | "unresolved";

/**
 * One word for a thread, in display priority: outdated, then resolved, then unresolved. The inbox
 * and the panel's Unresolved filter count `!isResolved`, so an outdated thread nobody resolved is
 * still unresolved there.
 */
export function threadState(
  thread: Pick<ReviewThread, "isResolved" | "isOutdated">,
): ThreadState {
  if (thread.isOutdated) return "outdated";
  return thread.isResolved ? "resolved" : "unresolved";
}

const TOKEN_LIKE = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/;

export const prDetailSchema = z
  .object({
    nodeId: z.string().min(1),
    owner: z.string().min(1),
    repo: z.string().min(1),
    number: z.number().int().min(1),
    title: text,
    url: githubUrl,
    state: z.literal("open"),
    isDraft: z.boolean(),
    isFork: z.boolean(),
    author: z.string().min(1),
    base: z.string().min(1),
    head: z.string().min(1),
    headOid: z.string().min(1),
    ci: z.enum(CI_STATES),
    review: z.enum(REVIEW_STATES),
    body: text,
    bodyTruncated: z.boolean().default(false),
    createdAt: iso,
    updatedAt: iso,
    viewerLogin: z.string().min(1),
    timeline: z.array(timelineEntrySchema),
    timelineTruncated: z.boolean(),
    files: z.array(changedFileSchema),
    filesTruncated: z.boolean(),
    totals: z.object({ files: count, additions: count, deletions: count }),
    threads: z.array(reviewThreadSchema),
    threadsTruncated: z.boolean(),
    loadedAt: iso,
  })
  // Data-model rule P4: a stored or shown PR holds no token.
  .refine((detail) => !TOKEN_LIKE.test(JSON.stringify(detail)), {
    message: "a token-shaped string is not allowed in a PR detail",
  });
export type PrDetail = z.infer<typeof prDetailSchema>;

const marksSchema = z.object({
  viewed: z.record(z.string(), z.literal(true)),
  done: z.record(z.string(), z.literal(true)),
});
export type PrMarks = z.infer<typeof marksSchema>;

export const EMPTY_MARKS: PrMarks = { viewed: {}, done: {} };

/** What the page is built from (data-model.md, "Page results"). */
export const prPageResultSchema = z.discriminatedUnion("result", [
  z.object({
    result: z.literal("ready"),
    detail: prDetailSchema,
    tracked: z.boolean(),
    list: z.enum(["mine", "review"]).nullable(),
    marks: marksSchema,
    marksSince: iso.nullable(),
    partial: z.array(errorCodeSchema),
  }),
  z.object({
    result: z.literal("ready_stored"),
    detail: prDetailSchema,
    list: z.enum(["mine", "review"]).nullable(),
    marks: marksSchema,
    marksSince: iso.nullable(),
    reason: errorCodeSchema,
    retryAt: iso.nullable(),
  }),
  z.object({
    result: z.literal("not_tracked"),
    state: z.enum(["merged", "closed"]),
    url: githubUrl,
  }),
  z.object({
    result: z.literal("error"),
    code: errorCodeSchema,
    retryAt: iso.nullable(),
  }),
  z.object({ result: z.literal("invalid_address") }),
]);
export type PrPageResult = z.infer<typeof prPageResultSchema>;
