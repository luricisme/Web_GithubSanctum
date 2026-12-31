import { z } from "zod";
import {
  DELETE_REASONS,
  DRAFT_MODES,
  MAX_COMMENT,
  MAX_INSTRUCTION,
  MAX_SCOPE_FILES,
  MAX_SUMMARY,
  VERDICTS,
} from "./limits";
import type { SubmitPreview } from "./schema";

// The inputs and results of the review server actions (specs/007-ai-review-line-comments/contracts/
// review-actions.md). They live here, not in src/app/pr/review-actions.ts, because a "use server"
// file may export async functions only.

const nodeId = z.string().min(1).max(200);
const oid = z.string().regex(/^[0-9a-f]{40}$/);
const path = z.string().min(1).max(4096);
const side = z.enum(["LEFT", "RIGHT"]);
const line = z.number().int().min(1).max(10_000_000);
const text = z.string().max(MAX_COMMENT);
const version = z.number().int().positive();

export const getRunPanelInput = z
  .object({
    owner: z.string().min(1).max(100),
    repo: z.string().min(1).max(100),
    number: z.number().int().positive(),
  })
  .strict();

import type { LinkedIssuesLine } from "@/lib/issues/schema";

/** What the run panel shows (contracts/review-actions.md, `getRunPanel`). */
export type RunPanelData = {
  nodeId: string;
  mode: "review" | "self";
  isDraft: boolean;
  preflight:
    | { ok: true }
    | {
        ok: false;
        missing: "copilot" | "reposFolder" | "model";
        message: string;
        link: string;
      };
  models: { id: string; name: string; usage: string | null }[];
  defaultModel: string | null;
  ruleSets: { id: number; name: string; ticked: boolean }[];
  /** No enabled rule set applies to this repository. */
  noRules: boolean;
  /** "Only changes since my last review" (feature 007, US5); null until the review context is read. */
  sinceLast: {
    available: boolean;
    lastOid: string | null;
    reason: string | null;
  } | null;
  runningRunId: number | null;
  /** The last run of this PR that has ended, for the notices of the panel. */
  lastRunId: number | null;
  /** Feature 011: the keys the run would load, null when the feature is off or Jira is not set up. */
  linkedIssues: LinkedIssuesLine;
};

const prRef = z
  .object({
    owner: z.string().min(1).max(100),
    repo: z.string().min(1).max(100),
    number: z.number().int().positive(),
  })
  .strict();

export const startReviewRunInput = z
  .object({
    ref: prRef,
    nodeId,
    mode: z.enum(DRAFT_MODES),
    model: z.string().min(1).max(200),
    ruleSetIds: z.array(z.number().int().positive()).max(50),
    instruction: z.string().max(MAX_INSTRUCTION).optional(),
    range: z.enum(["whole", "since_last"]),
    files: z.array(path).max(MAX_SCOPE_FILES).optional(),
    restart: z.boolean().optional(),
  })
  .strict();

export const cancelReviewRunInput = z
  .object({ runId: z.number().int().positive() })
  .strict();

export const retryFailedBatchesInput = z
  .object({
    runId: z.number().int().positive(),
    model: z.string().min(1).max(200).optional(),
  })
  .strict();

export const addCommentInput = z
  .object({
    ref: prRef,
    nodeId,
    headOid: oid,
    path,
    side,
    line,
    startLine: line.optional(),
    body: text,
    suggestion: text.optional(),
  })
  .strict();

export const editCommentInput = z
  .object({
    id: z.number().int().positive(),
    body: text,
    suggestion: text.nullable().optional(),
    expectedVersion: version,
  })
  .strict();

export const deleteCommentInput = z
  .object({
    id: z.number().int().positive(),
    reason: z.enum(DELETE_REASONS).optional(),
    expectedVersion: version,
  })
  .strict();

export const restoreCommentInput = z
  .object({ id: z.number().int().positive(), expectedVersion: version })
  .strict();

export const reanchorCommentInput = z
  .object({
    id: z.number().int().positive(),
    headOid: oid,
    path,
    side,
    line,
    startLine: line.optional(),
    expectedVersion: version,
  })
  .strict();

export const setDraftFieldsInput = z
  .object({
    nodeId,
    verdict: z.enum(VERDICTS).optional(),
    summary: z.string().max(MAX_SUMMARY).optional(),
    expectedVersion: version,
  })
  .strict();

export const discardDraftInput = z.object({ nodeId }).strict();
export const prepareSubmitInput = z.object({ nodeId }).strict();
export const submitReviewInput = z
  .object({
    nodeId,
    headOid: oid,
    verdict: z.enum(VERDICTS),
    summary: z.string().max(MAX_SUMMARY),
    expectedVersion: version,
  })
  .strict();
export const reconcileSubmitInput = z.object({ nodeId }).strict();
export const prefillRuleInput = z
  .object({ commentId: z.number().int().positive() })
  .strict();

export type ReviewActionCode =
  | "invalid_input"
  | "unavailable"
  | "not_found"
  | "conflict"
  | "pr_ended"
  | "read_only"
  | "head_moved"
  | "not_submittable"
  | "submit_pending"
  | "run_in_progress"
  | "too_many_runs"
  | "blocked"
  | "preflight"
  | "token_rejected"
  | "rate_limited"
  | "sso_required"
  | "access_denied"
  | "review_rejected"
  | "outcome_unknown"
  | "pr_not_found"
  | "github_unavailable"
  | "network"
  | "unknown";

/** The draft without its comments: what a comment-level answer carries so the browser can keep its draft in step. */
export type DraftMeta = Omit<import("./schema").DraftView, "comments">;

export type ReviewActionResult<T = Record<never, never>> =
  | ({ ok: true } & T)
  | {
      ok: false;
      code: ReviewActionCode;
      message: string;
      /** Set with `head_moved` and `blocked` so the dialog can show the fresh state. */
      preview?: SubmitPreview;
      blocked?: { commentId: number; reason: string }[];
      retryAt?: string | null;
    };

// Plain words for the person; nothing from the database, from GitHub or from Copilot.
const MESSAGES: Record<ReviewActionCode, string> = {
  invalid_input: "That was not understood, so nothing was changed.",
  unavailable:
    "That could not be saved. Check that the local database is running, then try again.",
  not_found: "That comment or draft no longer exists, so nothing was changed.",
  conflict:
    "This was changed somewhere else since you loaded it. It has been reloaded; try again.",
  pr_ended:
    "This pull request was merged or closed, so nothing can be sent. Your unsent comments are kept read-only.",
  read_only: "This draft can no longer be changed.",
  head_moved:
    "The pull request has new commits. Reload the diff and try again.",
  not_submittable:
    "Findings on your own pull request are only for you and are never sent.",
  submit_pending:
    "Waiting to learn whether GitHub accepted the last review. It is checked again before you can send another.",
  too_many_runs:
    "Three runs are already working. Wait for one to finish, or cancel it.",
  run_in_progress: "A review is already running for this pull request.",
  blocked: "Some comments cannot be sent yet. Re-anchor or drop them first.",
  preflight: "A review cannot start yet. See what is missing in the panel.",
  token_rejected:
    "GitHub did not accept the token. Check it in Setup, Connections.",
  rate_limited: "GitHub is limiting requests right now. Try again later.",
  sso_required:
    "This organisation needs the token authorised for single sign-on. See Setup, Connections.",
  access_denied:
    "GitHub refused this because your account is not allowed to do it here.",
  review_rejected:
    "GitHub refused the review, so nothing was posted. Your draft is unchanged.",
  outcome_unknown:
    "The connection dropped, so it is not known whether GitHub accepted the review. It will be checked before you can send again.",
  pr_not_found: "GitHub could not find this pull request.",
  github_unavailable:
    "GitHub is not answering right now. Your draft is unchanged.",
  network: "GitHub could not be reached. Your draft is unchanged.",
  unknown: "Something went wrong, and nothing was changed.",
};

export function failure(
  code: ReviewActionCode,
  extra: Partial<Extract<ReviewActionResult, { ok: false }>> = {},
): Extract<ReviewActionResult, { ok: false }> {
  return { ok: false, code, message: MESSAGES[code], ...extra };
}

export const messageFor = (code: ReviewActionCode) => MESSAGES[code];
