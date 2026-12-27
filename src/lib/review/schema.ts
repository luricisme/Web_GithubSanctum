import { z } from "zod";
import { safeRelativePath } from "@/lib/ai/anchor-paths";
import { issuesResultSchema } from "@/lib/issues/schema";
import { SEVERITIES } from "@/lib/rules/limits";
import {
  COMMENT_SOURCES,
  DELETE_REASONS,
  DRAFT_MODES,
  MAX_COMMENT,
  MAX_SUMMARY,
  VERDICTS,
} from "./limits";

// The view models of the review flow (specs/007-ai-review-line-comments/data-model.md, "View
// models"). Plain data: times are ISO strings so the same value is stored, sent to the browser and
// compared on both sides. Text is never interpreted as markup.

const TOKEN_LIKE = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/;
const noToken = (value: unknown) => !TOKEN_LIKE.test(JSON.stringify(value));
const TOKEN_MESSAGE = "a token-shaped string is not allowed in a review draft";

const safePath = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (path) => safeRelativePath(path) === path,
    "not a safe relative path",
  );

const side = z.enum(["LEFT", "RIGHT"]);

export const draftCommentSchema = z
  .object({
    id: z.number().int().positive(),
    source: z.enum(COMMENT_SOURCES),
    path: safePath,
    side,
    line: z.number().int().min(1),
    startLine: z.number().int().min(1).nullable(),
    severity: z.enum(SEVERITIES).nullable(),
    rule: z.object({ title: z.string(), setName: z.string() }).nullable(),
    explanation: z.string(),
    body: z
      .string()
      .max(MAX_COMMENT)
      .refine((text) => text.trim() !== "", "empty"),
    suggestion: z.string().max(MAX_COMMENT).nullable(),
    edited: z.boolean(),
    state: z.enum(["active", "deleted"]),
    deleteReason: z.enum(DELETE_REASONS).nullable(),
    stale: z.boolean(),
    notAnchored: z.boolean(),
    githubFlag: z.enum(["changed_on_github", "missing_on_github"]).nullable(),
    similarThreadId: z.string().nullable(),
    version: z.number().int().positive(),
  })
  .refine((c) => c.startLine === null || c.startLine <= c.line, {
    message: "startLine after line",
    path: ["startLine"],
  })
  .refine((c) => c.suggestion === null || c.side === "RIGHT", {
    message: "a suggestion needs the right side",
    path: ["suggestion"],
  })
  .refine(noToken, TOKEN_MESSAGE);
export type DraftCommentView = z.infer<typeof draftCommentSchema>;

export const draftSchema = z
  .object({
    nodeId: z.string().min(1),
    mode: z.enum(DRAFT_MODES),
    state: z.enum(["open", "submitted", "closed_readonly"]),
    verdict: z.enum(VERDICTS).nullable(),
    summary: z.string().max(MAX_SUMMARY),
    submitState: z.enum(["idle", "sending", "unknown"]),
    submittedUrl: z
      .string()
      .nullable()
      .refine(
        (url) => url === null || url.startsWith("https://github.com/"),
        "not a github.com address",
      ),
    comments: z.array(draftCommentSchema),
    version: z.number().int().positive(),
  })
  .refine(noToken, TOKEN_MESSAGE);
export type DraftView = z.infer<typeof draftSchema>;

export const droppedFindingSchema = z.object({
  path: z.string(),
  line: z.number().int(),
  side,
  reason: z.string(),
});
export type DroppedFinding = z.infer<typeof droppedFindingSchema>;

export const runStatusSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["running", "done", "failed", "cancelled"]),
  stage: z.string(),
  batch: z.number().int().min(0),
  batches: z.number().int().min(0),
  keptCount: z.number().int().min(0),
  dropped: z.array(droppedFindingSchema),
  failure: z
    .object({ reason: z.string(), message: z.string(), next: z.string() })
    .nullable(),
  noRules: z.boolean(),
  partialFiles: z.number().int().min(0),
  failedBatches: z.array(
    z.object({
      batch: z.number().int().min(1),
      files: z.array(z.string()),
      reason: z.string(),
    }),
  ),
  retryOf: z.number().int().positive().nullable(),
  /** Feature 011: the issues loaded for this run, or null (feature off, nothing loaded). */
  issues: issuesResultSchema.nullable(),
});
export type RunStatusView = z.infer<typeof runStatusSchema>;

export const submitPreviewSchema = z.object({
  comments: z.array(draftCommentSchema),
  deletedCount: z.number().int().min(0),
  verdictOptions: z.array(z.enum(VERDICTS)),
  /** Feature 012: selected when the draft has no verdict yet. */
  defaultVerdict: z.enum(VERDICTS),
  suggestedSummary: z.string(),
  replacesPending: z.boolean(),
  pendingDiffers: z.boolean(),
  blocked: z.array(
    z.object({
      commentId: z.number().int().positive(),
      reason: z.enum(["not_anchored", "too_long", "empty"]),
    }),
  ),
  headOid: z.string().regex(/^[0-9a-f]{40}$/),
  stale: z.boolean(),
});
export type SubmitPreview = z.infer<typeof submitPreviewSchema>;
