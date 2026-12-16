"use server";

import { desc, eq } from "drizzle-orm";
import { effectiveRules } from "@/lib/rules/effective";
import {
  prefillRule as prefillOf,
  type RulePrefill,
} from "@/lib/review/prefill-rule";
import { modelFor } from "@/lib/models/settings";
import { isAnchored } from "@/lib/ai/anchor";
import {
  addCommentInput,
  cancelReviewRunInput,
  deleteCommentInput,
  discardDraftInput,
  editCommentInput,
  prefillRuleInput,
  prepareSubmitInput,
  reconcileSubmitInput,
  submitReviewInput,
  failure,
  reanchorCommentInput,
  restoreCommentInput,
  retryFailedBatchesInput,
  setDraftFieldsInput,
  getRunPanelInput,
  startReviewRunInput,
  type ReviewActionCode,
  type DraftMeta,
  type ReviewActionResult,
  type RunPanelData,
} from "@/lib/review/actions";
import type {
  DraftCommentView,
  RunStatusView,
  SubmitPreview,
} from "@/lib/review/schema";
import { getDb } from "@/server/db/client";
import { reviewRuns } from "@/server/db/schema";
import {
  fetchReviewContext,
  fetchReviewTarget,
  getConfiguredClient,
  GithubError,
} from "@/server/github";
import { linkedIssuesLine } from "@/server/issues/panel-line";
import { logSafe } from "@/server/log";
import { loadModelSettings } from "@/server/models/store";
import { listRuleSets } from "@/server/rules/store";
import { cancelActiveRun, isLiveRun } from "@/server/review/active-runs";
import {
  addMineComment,
  deleteComment as deleteCommentRow,
  discardDraft as discardDraftRow,
  editComment as editCommentRow,
  reanchorComment as reanchorCommentRow,
  restoreComment as restoreCommentRow,
  setDraftFields as setDraftFieldsRow,
} from "@/server/review/edit";
import { closeDraft } from "@/server/review/lifecycle";
import { readLive } from "@/server/review/live";
import {
  prepareSubmit as prepareSubmitRow,
  reconcileSubmit as reconcileSubmitRow,
  submitReview as submitReviewRow,
  type SubmitFailureCode,
} from "@/server/review/submit";
import {
  ReviewStoreError,
  getCommentRow,
  getDraftRow,
  toCommentView,
  toDraftView,
  type DraftRow,
} from "@/server/review/store";
import { preflightReview } from "@/server/review/preflight";
import { startReviewJob, sweepInterrupted } from "@/server/review/run";
import { readRunStatus } from "@/server/review/status";
import { now } from "@/server/clock";

// The server actions of the review run (specs/007-ai-review-line-comments/contracts/review-actions.md).
// Each one parses its input with Zod, answers `{ ok: true, ... }` or `{ ok: false, code, message }`,
// never throws to the client, and writes only the local database. A run reads GitHub and prepares the
// PR's worktree (005); nothing here writes to GitHub.

const KNOWN: readonly string[] = [
  "token_rejected",
  "rate_limited",
  "sso_required",
  "access_denied",
  "review_rejected",
  "outcome_unknown",
  "pr_not_found",
  "github_unavailable",
  "network",
];

/** A GitHub failure as an action result: its code and, for a rate limit, when to try again. */
function fromGithub(error: GithubError) {
  const code = (
    KNOWN.includes(error.code) ? error.code : "unknown"
  ) as ReviewActionCode;
  return failure(code, { retryAt: error.retryAt?.toISOString() ?? null });
}

/** What the run panel shows for one PR: the preflight, the models, the rule sets and any running run. */
export async function getRunPanel(
  input: unknown,
): Promise<ReviewActionResult<{ panel: RunPanelData }>> {
  const parsed = getRunPanelInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const client = getConfiguredClient();
  if (!client) return failure("token_rejected");
  try {
    const target = await fetchReviewTarget(client, parsed.data);
    if (target.kind === "ended") return failure("pr_ended");
    const mine =
      target.authorLogin.toLowerCase() === target.viewerLogin.toLowerCase();

    const [pre, sets] = await Promise.all([preflightReview(), listRuleSets()]);
    const repo = `${parsed.data.owner}/${parsed.data.repo}`;
    const used = new Set(effectiveRules(sets, repo).used.map((u) => u.set.id));
    const enabled = sets.filter((set) => set.enabled);

    const db = getDb();
    await sweepInterrupted(db, target.nodeId, isLiveRun, now());
    const [last] = await db
      .select({ id: reviewRuns.id, status: reviewRuns.status })
      .from(reviewRuns)
      .where(eq(reviewRuns.nodeId, target.nodeId))
      .orderBy(desc(reviewRuns.id))
      .limit(1);

    // "Only changes since my last review" is offered when I reviewed before and the head moved (US5).
    let sinceLast: RunPanelData["sinceLast"] = null;
    if (!mine) {
      const ctx = await fetchReviewContext(
        client,
        parsed.data,
        target.target.headOid,
        target.viewerLogin,
      );
      if (ctx.lastReview)
        sinceLast = {
          available: ctx.sinceLastUsable,
          lastOid: ctx.lastReview.commitId,
          reason: ctx.sinceLastUsable
            ? null
            : ctx.lastReview.commitId === target.target.headOid
              ? "nothing_changed"
              : "commit_gone",
        };
    }
    const available = pre.ok ? pre.models : [];
    const panel: RunPanelData = {
      nodeId: target.nodeId,
      mode: mine ? "self" : "review",
      isDraft: target.isDraft,
      preflight: pre.ok
        ? { ok: true }
        : {
            ok: false,
            missing: pre.missing,
            message: pre.message,
            link: pre.link,
          },
      models: available.map((m) => ({
        id: m.id,
        name: m.name,
        usage: m.usage,
      })),
      defaultModel: pre.ok ? pre.defaultModel : null,
      ruleSets: enabled.map((set) => ({
        id: set.id,
        name: set.name,
        ticked: used.has(set.id),
      })),
      noRules:
        used.size === 0 ||
        enabled.every((set) => !used.has(set.id) || set.rules.length === 0),
      sinceLast,
      runningRunId: last?.status === "running" ? last.id : null,
      lastRunId: last && last.status !== "running" ? last.id : null,
      linkedIssues: await linkedIssuesLine(client, parsed.data, {
        headRefName: target.target.headRefName,
        title: target.title,
        body: target.body,
      }),
    };
    return { ok: true, panel };
  } catch (error) {
    if (error instanceof GithubError) return fromGithub(error);
    logSafe("the run panel could not be built", error);
    return failure("unavailable");
  }
}

/** Starts a review run (or a self-review) and returns its id at once; the browser polls its status. */
export async function startReviewRun(
  input: unknown,
): Promise<ReviewActionResult<{ runId: number }>> {
  const parsed = startReviewRunInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const data = parsed.data;
  try {
    const pre = await preflightReview();
    if (!pre.ok) return failure("preflight", { message: pre.message });
    const choice = modelFor("review", await loadModelSettings(), data.model);
    if (choice.model !== data.model)
      return failure("preflight", {
        message:
          "That model is not offered in the run panel. Choose one of the listed models.",
      });

    const started = await startReviewJob(
      {
        nodeId: data.nodeId,
        ref: data.ref,
        mode: data.mode,
        model: data.model,
        reposFolder: pre.reposFolder,
        ruleSetIds: data.ruleSetIds,
        instruction: data.instruction ?? null,
        range: data.range,
        files: data.files,
        restart: data.restart,
      },
      undefined,
      getDb(),
      isLiveRun,
    );
    if ("code" in started) {
      if (started.github) return fromGithub(started.github);
      return failure(
        started.code,
        started.message ? { message: started.message } : {},
      );
    }
    return { ok: true, runId: started.runId };
  } catch (error) {
    if (error instanceof GithubError) return fromGithub(error);
    logSafe("a review run could not be started", error);
    return failure("unavailable");
  }
}

/** Cancels a running review; what finished before stays in the draft. */
export async function cancelReviewRun(
  input: unknown,
): Promise<ReviewActionResult<{ status: RunStatusView }>> {
  const parsed = cancelReviewRunInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    await cancelActiveRun(parsed.data.runId);
    const status = await readRunStatus(parsed.data.runId);
    return status ? { ok: true, status } : failure("not_found");
  } catch (error) {
    logSafe("a review run could not be cancelled", error);
    return failure("unavailable");
  }
}

/**
 * Runs again only the files of the batches that failed (spec FR-008): a new run row with `retry_of`,
 * the same range, rules and instruction as the run it retries. Only a run that ended with failed batches.
 */
export async function retryFailedBatches(
  input: unknown,
): Promise<ReviewActionResult<{ runId: number }>> {
  const parsed = retryFailedBatchesInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const db = getDb();
    const [run] = await db
      .select()
      .from(reviewRuns)
      .where(eq(reviewRuns.id, parsed.data.runId))
      .limit(1);
    if (!run || run.status !== "done" || run.failedBatches.length === 0)
      return failure("not_found");
    const pre = await preflightReview();
    if (!pre.ok) return failure("preflight", { message: pre.message });
    const model = parsed.data.model ?? run.model;
    const choice = modelFor("review", await loadModelSettings(), model);
    if (choice.model !== model)
      return failure("preflight", {
        message:
          "That model is not offered in the run panel. Choose one of the listed models.",
      });
    const files = [
      ...new Set(run.failedBatches.flatMap((batch) => batch.files)),
    ];
    const started = await startReviewJob(
      {
        nodeId: run.nodeId,
        ref: { owner: run.owner, repo: run.repo, number: run.number },
        mode: run.mode === "self" ? "self" : "review",
        model,
        reposFolder: pre.reposFolder,
        ruleSetIds: run.ruleSetIds,
        instruction: run.instruction,
        range: run.range === "since_last" ? "since_last" : "whole",
        sinceOid: run.sinceOid,
        files,
        retryOf: run.id,
      },
      undefined,
      db,
      isLiveRun,
    );
    if ("code" in started) {
      if (started.github) return fromGithub(started.github);
      return failure(started.code);
    }
    return { ok: true, runId: started.runId };
  } catch (error) {
    if (error instanceof GithubError) return fromGithub(error);
    logSafe("failed batches could not be retried", error);
    return failure("unavailable");
  }
}

// ---------------------------------------------------------------- the draft (contracts/review-actions.md, "Draft")

function storeFailure(error: unknown, label: string) {
  if (error instanceof ReviewStoreError) {
    const map = {
      conflict: "conflict",
      not_found: "not_found",
      read_only: "read_only",
      invalid: "invalid_input",
      head_moved: "head_moved",
    } as const;
    return failure(map[error.code]);
  }
  if (error instanceof GithubError) return fromGithub(error);
  logSafe(label, error);
  return failure("unavailable");
}

const metaOf = (row: DraftRow): DraftMeta => {
  const view = toDraftView(row, []);
  const { comments: _unused, ...meta } = view;
  void _unused;
  return meta;
};

/** My own comment on a line of the diff. The PR is read live, so it works for a PR outside the inbox. */
export async function addComment(
  input: unknown,
): Promise<
  ReviewActionResult<{ comment: DraftCommentView; draft: DraftMeta }>
> {
  const parsed = addCommentInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const data = parsed.data;
  try {
    const live = await readLive(data.ref);
    if (live.kind === "ended") {
      await closeDraft(data.nodeId);
      return failure("pr_ended");
    }
    if (live.nodeId !== data.nodeId) return failure("invalid_input");
    if (live.mine)
      return failure("invalid_input", {
        message:
          "This is your own pull request: findings on it are only for you, so you cannot add comments to it.",
      });
    if (live.target.headOid !== data.headOid) return failure("head_moved");
    const row = await addMineComment(
      {
        nodeId: data.nodeId,
        ref: data.ref,
        headOid: data.headOid,
        placement: {
          path: data.path,
          side: data.side,
          line: data.line,
          startLine: data.startLine ?? null,
        },
        body: data.body,
        suggestion: data.suggestion ?? null,
      },
      (placement) =>
        isAnchored(live.anchors, {
          ...placement,
          startLine: placement.startLine ?? undefined,
        }),
    );
    const draft = await getDraftRow(data.nodeId);
    return { ok: true, comment: toCommentView(row), draft: metaOf(draft!) };
  } catch (error) {
    return storeFailure(error, "a draft comment could not be added");
  }
}

export async function editComment(
  input: unknown,
): Promise<ReviewActionResult<{ comment: DraftCommentView }>> {
  const parsed = editCommentInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const row = await editCommentRow({
      id: parsed.data.id,
      expectedVersion: parsed.data.expectedVersion,
      body: parsed.data.body,
      suggestion: parsed.data.suggestion,
    });
    return { ok: true, comment: toCommentView(row) };
  } catch (error) {
    return storeFailure(error, "a draft comment could not be edited");
  }
}

/** Deletes a comment (or dismisses a self-review finding), with a reason if one was given; restorable. */
export async function deleteComment(
  input: unknown,
): Promise<ReviewActionResult<{ comment: DraftCommentView }>> {
  const parsed = deleteCommentInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const row = await deleteCommentRow(parsed.data);
    return { ok: true, comment: toCommentView(row) };
  } catch (error) {
    return storeFailure(error, "a draft comment could not be deleted");
  }
}

export async function restoreComment(
  input: unknown,
): Promise<ReviewActionResult<{ comment: DraftCommentView }>> {
  const parsed = restoreCommentInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const row = await restoreCommentRow(parsed.data);
    return { ok: true, comment: toCommentView(row) };
  } catch (error) {
    return storeFailure(error, "a draft comment could not be restored");
  }
}

/** Moves a comment to another line of the current diff, read live. */
export async function reanchorComment(
  input: unknown,
): Promise<ReviewActionResult<{ comment: DraftCommentView }>> {
  const parsed = reanchorCommentInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const data = parsed.data;
  try {
    const current = await getCommentRow(data.id);
    if (!current) return failure("not_found");
    const draft = await getDraftRow(current.nodeId);
    if (!draft) return failure("not_found");
    const ref = { owner: draft.owner, repo: draft.repo, number: draft.number };
    const live = await readLive(ref);
    if (live.kind === "ended") {
      await closeDraft(draft.nodeId);
      return failure("pr_ended");
    }
    if (live.target.headOid !== data.headOid) return failure("head_moved");
    const row = await reanchorCommentRow(
      {
        id: data.id,
        expectedVersion: data.expectedVersion,
        headOid: data.headOid,
        placement: {
          path: data.path,
          side: data.side,
          line: data.line,
          startLine: data.startLine ?? null,
        },
      },
      (placement) =>
        isAnchored(live.anchors, {
          ...placement,
          startLine: placement.startLine ?? undefined,
        }),
    );
    return { ok: true, comment: toCommentView(row) };
  } catch (error) {
    return storeFailure(error, "a draft comment could not be moved");
  }
}

/** The verdict and the summary being written in the Submit dialog (saved as I go). */
export async function setDraftFields(
  input: unknown,
): Promise<ReviewActionResult<{ draft: DraftMeta }>> {
  const parsed = setDraftFieldsInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const row = await setDraftFieldsRow(parsed.data);
    return { ok: true, draft: metaOf(row) };
  } catch (error) {
    return storeFailure(error, "the draft could not be saved");
  }
}

export async function discardDraft(
  input: unknown,
): Promise<ReviewActionResult> {
  const parsed = discardDraftInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    await discardDraftRow(parsed.data.nodeId);
    return { ok: true };
  } catch (error) {
    return storeFailure(error, "the draft could not be discarded");
  }
}

// ---------------------------------------------------------------- Submit (the only writes to GitHub)

function submitFailure(
  code: SubmitFailureCode,
  extra: {
    message?: string;
    github?: GithubError;
    preview?: SubmitPreview;
    blocked?: { commentId: number; reason: string }[];
  } = {},
) {
  if (extra.github) {
    const base = fromGithub(extra.github);
    return { ...base, ...(extra.preview ? { preview: extra.preview } : {}) };
  }
  return failure(code as ReviewActionCode, {
    ...(extra.message ? { message: extra.message } : {}),
    ...(extra.preview ? { preview: extra.preview } : {}),
    ...(extra.blocked ? { blocked: extra.blocked } : {}),
  });
}

/** What Submit would send, with the exact text of every comment, read live. Writes nothing. */
export async function prepareSubmit(
  input: unknown,
): Promise<ReviewActionResult<{ preview: SubmitPreview; draft: DraftMeta }>> {
  const parsed = prepareSubmitInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const result = await prepareSubmitRow(parsed.data.nodeId);
    if (!result.ok) return submitFailure(result.code, result);
    const row = await getDraftRow(parsed.data.nodeId);
    return { ok: true, preview: result.preview, draft: metaOf(row!) };
  } catch (error) {
    logSafe("the submit could not be prepared", error);
    return failure("unavailable");
  }
}

/**
 * Posts the draft as ONE review, after the confirm step. Never called by anything but the Submit dialog's
 * Confirm button. Nothing is sent unless every check of the pipeline passes; the draft is kept until
 * GitHub accepts the review.
 */
export async function submitReview(
  input: unknown,
): Promise<ReviewActionResult<{ url: string }>> {
  const parsed = submitReviewInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const result = await submitReviewRow(parsed.data);
    if (!result.ok) return submitFailure(result.code, result);
    return { ok: true, url: result.url };
  } catch (error) {
    logSafe("a review could not be submitted", error);
    return failure("unavailable");
  }
}

/** After an unknown outcome: asks GitHub whether the review was taken (research R8). */
export async function reconcileSubmit(input: unknown): Promise<
  ReviewActionResult<{
    state: "idle" | "sending" | "unknown";
    url: string | null;
  }>
> {
  const parsed = reconcileSubmitInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    return { ok: true, ...(await reconcileSubmitRow(parsed.data.nodeId)) };
  } catch (error) {
    logSafe("a submit could not be reconciled", error);
    return failure("unavailable");
  }
}

// ---------------------------------------------------------------- Save as rule

/**
 * What the new-rule form starts with for a comment, and the rule sets it can go in. The write itself is
 * Setup's `saveRule` / `createRuleSet`, unchanged; nothing in the draft changes.
 */
export async function prefillRule(input: unknown): Promise<
  ReviewActionResult<{
    prefill: RulePrefill;
    sets: { id: number; name: string }[];
  }>
> {
  const parsed = prefillRuleInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  try {
    const comment = await getCommentRow(parsed.data.commentId);
    if (!comment) return failure("not_found");
    const sets = await listRuleSets();
    return {
      ok: true,
      prefill: prefillOf({ body: comment.body, severity: comment.severity }),
      sets: sets.map((set) => ({ id: set.id, name: set.name })),
    };
  } catch (error) {
    logSafe("a rule could not be prefilled", error);
    return failure("unavailable");
  }
}
