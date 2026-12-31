import { eq, inArray } from "drizzle-orm";
import { isAnchored } from "@/lib/ai/anchor";
import type { PrRef } from "@/lib/pr/address";
import type { DraftCommentView, SubmitPreview } from "@/lib/review/schema";
import type { Verdict } from "@/lib/review/limits";
import { getSettings } from "@/server/settings/store";
import { draftSummary } from "@/lib/review/summary";
import {
  blockedComments,
  postedBody,
  verdictOptions,
  verdictProblem,
} from "@/lib/review/submit-preview";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { reviewDrafts, reviewRuns } from "@/server/db/schema";
import {
  createReview,
  deletePendingReview,
  findSubmittedReview,
  getConfiguredClient,
  GithubError,
  type GithubClient,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { recordActivity, recordFindingOutcome } from "@/server/activity/record";
import { closeDraft } from "./lifecycle";
import { readPendingForSubmit } from "./pending-sync";
import { readLive, type Live } from "./live";
import {
  ReviewStoreError,
  getCommentRows,
  getDraftRow,
  toCommentView,
  updateDraftVersioned,
  type CommentRow,
  type Db,
  type DraftRow,
} from "./store";

// Submit: the only place the review flow writes to GitHub (specs/007-ai-review-line-comments/
// contracts/github-review-operations.md, "Order inside a confirmed submit"). The preview lists every
// comment with the exact text that will be posted; the confirm re-reads the PR, checks every position
// against the diff GitHub shows now, and sends ONE review in ONE request. The local draft is kept until
// GitHub accepts it. An outcome that is not known is settled by looking at GitHub before another submit.

/** A pending review of mine on GitHub (feature 007, US4): its id and what it held. */
export type PendingReview = { reviewId: number; differs: boolean };

export type SubmitDeps = {
  now: () => Date;
  readLive: (ref: PrRef) => Promise<Live>;
  /** My pending review on github.com, or null (US4 supplies the real read). */
  readPending: (
    ref: PrRef,
    viewerLogin: string,
    draft: DraftRow,
    comments: CommentRow[],
  ) => Promise<PendingReview | null>;
  deletePending: (ref: PrRef, reviewId: number) => Promise<void>;
  createReview: (
    ref: PrRef,
    input: Parameters<typeof createReview>[2],
    anchors: Parameters<typeof createReview>[3],
  ) => Promise<{ id: number; url: string }>;
  findSubmitted: (
    ref: PrRef,
    viewerLogin: string,
    match: { since: Date; commitId: string; commentCount: number },
  ) => Promise<{ id: number; url: string } | null>;
};

function client(): GithubClient {
  const c = getConfiguredClient();
  if (!c) throw new GithubError("token_rejected");
  return c;
}

export function defaultSubmitDeps(): SubmitDeps {
  return {
    now: clockNow,
    readLive,
    readPending: readPendingForSubmit,
    deletePending: (ref, id) => deletePendingReview(client(), ref, id),
    createReview: (ref, input, options) =>
      createReview(client(), ref, input, options),
    findSubmitted: (ref, viewer, match) =>
      findSubmittedReview(client(), ref, viewer, match),
  };
}

export type SubmitFailureCode =
  | "not_found"
  | "read_only"
  | "not_submittable"
  | "submit_pending"
  | "conflict"
  | "pr_ended"
  | "head_moved"
  | "blocked"
  | "invalid_input"
  | GithubError["code"];

export type PrepareResult =
  | { ok: true; preview: SubmitPreview }
  | {
      ok: false;
      code: SubmitFailureCode;
      message?: string;
      github?: GithubError;
    };

export type SubmitResult =
  | { ok: true; url: string }
  | {
      ok: false;
      code: SubmitFailureCode;
      message?: string;
      preview?: SubmitPreview;
      blocked?: { commentId: number; reason: string }[];
      github?: GithubError;
    };

// One submit at a time per PR in this process; the `submit_state` row covers other processes.
const guardKey = Symbol.for("sanctum.review.submit-guard");
type Holder = { [guardKey]?: Set<string> };
const inFlight = (): Set<string> =>
  ((globalThis as unknown as Holder)[guardKey] ??= new Set());

const RECONCILE_WINDOW_MS = 30_000;
const STALE_SENDING_MS = 5 * 60_000;

const refOf = (draft: DraftRow): PrRef => ({
  owner: draft.owner,
  repo: draft.repo,
  number: draft.number,
});

function viewsOf(
  rows: CommentRow[],
  live: Extract<Live, { kind: "open" }>,
): DraftCommentView[] {
  return rows.map((row) =>
    toCommentView(row, {
      headOid: live.target.headOid,
      isAnchored: (p) =>
        isAnchored(live.anchors, { ...p, startLine: p.startLine ?? undefined }),
    }),
  );
}

function previewOf(
  views: DraftCommentView[],
  live: Extract<Live, { kind: "open" }>,
  pending: PendingReview | null,
  defaultVerdict: Verdict,
): SubmitPreview {
  const active = views.filter((c) => c.state === "active");
  return {
    comments: active,
    deletedCount: views.length - active.length,
    verdictOptions: verdictOptions(active.length),
    defaultVerdict,
    suggestedSummary: draftSummary(active),
    replacesPending: pending !== null,
    pendingDiffers: pending?.differs ?? false,
    blocked: blockedComments(active),
    headOid: live.target.headOid,
    stale: active.some((c) => c.stale),
  };
}

/** Live reads only: what Submit would send, and what stops it. */
export async function prepareSubmit(
  nodeId: string,
  deps: SubmitDeps = defaultSubmitDeps(),
  db: Db = getDb(),
): Promise<PrepareResult> {
  const draft = await getDraftRow(nodeId, db);
  if (!draft) return { ok: false, code: "not_found" };
  if (draft.mode === "self") return { ok: false, code: "not_submittable" };
  if (draft.state !== "open") return { ok: false, code: "read_only" };
  if (draft.submitState !== "idle")
    return { ok: false, code: "submit_pending" };
  try {
    const live = await deps.readLive(refOf(draft));
    if (live.kind === "ended") {
      await closeDraft(nodeId, deps.now(), db);
      return { ok: false, code: "pr_ended" };
    }
    if (live.nodeId !== nodeId) return { ok: false, code: "invalid_input" };
    const rows = await getCommentRows(nodeId, db);
    const pending = await deps.readPending(
      refOf(draft),
      live.viewerLogin,
      draft,
      rows,
    );
    return {
      ok: true,
      preview: previewOf(
        viewsOf(rows, live),
        live,
        pending,
        (await getSettings()).settings.defaultVerdict,
      ),
    };
  } catch (error) {
    if (error instanceof GithubError)
      return { ok: false, code: error.code, github: error };
    throw error;
  }
}

/** Marks the draft submitted and writes what a record of a posted review needs, in one transaction. */
async function finalize(
  db: Db,
  draft: DraftRow,
  rows: CommentRow[],
  review: { id: number; url: string },
  verdict: Verdict,
  summary: string,
  replacedPending: boolean,
  headOid: string,
  at: Date,
): Promise<void> {
  const active = rows.filter((r) => r.state === "active");
  const runIds = [
    ...new Set(
      active.map((r) => r.runId).filter((id): id is number => id !== null),
    ),
  ];
  const runs = runIds.length
    ? await db.select().from(reviewRuns).where(inArray(reviewRuns.id, runIds))
    : [];
  const last = runs.sort((a, b) => b.id - a.id)[0];
  await db.transaction(async (tx) => {
    await tx
      .update(reviewDrafts)
      .set({
        state: "submitted",
        verdict,
        summary,
        submitState: "idle",
        submittedAt: at,
        submittedUrl: review.url,
        updatedAt: at,
      })
      .where(eq(reviewDrafts.nodeId, draft.nodeId));
    for (const row of active) {
      if (row.source !== "ai") continue;
      await recordFindingOutcome(tx, {
        runId: row.runId,
        commentId: row.id,
        owner: draft.owner,
        repo: draft.repo,
        number: draft.number,
        ruleTitle: row.ruleTitle,
        ruleSetName: row.ruleSetName,
        severity: row.severity,
        outcome: "posted",
        edited: row.edited,
      });
    }
    await recordActivity(tx, {
      kind: "review_submitted",
      owner: draft.owner,
      repo: draft.repo,
      number: draft.number,
      what: `Posted a review (${verdict.toLowerCase().replace("_", " ")}) with ${active.length} ${active.length === 1 ? "comment" : "comments"}`,
      where: review.url,
      source: last ? `run ${last.id}, ${last.model}` : "user",
      at,
      detail: {
        verdict,
        comments: {
          ai: active.filter((r) => r.source === "ai").length,
          mine: active.filter((r) => r.source === "mine").length,
          github_pending: active.filter((r) => r.source === "github_pending")
            .length,
        },
        replacedPending,
        reviewId: review.id,
        url: review.url,
        headOid,
        runIds,
        model: last?.model ?? null,
        cliVersion: last?.cliVersion ?? null,
        cliPath: last?.cliPath ?? null,
      },
    });
  });
}

/**
 * Posts the draft as one review. Nothing is sent unless the PR is open, the head is the one the preview
 * showed, every comment is on a line of the diff GitHub shows now, and the verdict can be sent.
 */
export async function submitReview(
  input: {
    nodeId: string;
    headOid: string;
    verdict: Verdict;
    summary: string;
    expectedVersion: number;
  },
  deps: SubmitDeps = defaultSubmitDeps(),
  db: Db = getDb(),
): Promise<SubmitResult> {
  const draft = await getDraftRow(input.nodeId, db);
  if (!draft) return { ok: false, code: "not_found" };
  if (draft.mode === "self") return { ok: false, code: "not_submittable" };
  if (draft.state !== "open") return { ok: false, code: "read_only" };
  if (draft.submitState !== "idle" || inFlight().has(input.nodeId))
    return { ok: false, code: "submit_pending" };
  if (draft.version !== input.expectedVersion)
    return { ok: false, code: "conflict" };

  const ref = refOf(draft);
  inFlight().add(input.nodeId);
  try {
    // 1. the PR now
    let live: Live;
    try {
      live = await deps.readLive(ref);
    } catch (error) {
      if (error instanceof GithubError)
        return { ok: false, code: error.code, github: error };
      throw error;
    }
    if (live.kind === "ended") {
      await closeDraft(input.nodeId, deps.now(), db);
      return { ok: false, code: "pr_ended" };
    }
    if (live.nodeId !== input.nodeId)
      return { ok: false, code: "invalid_input" };
    const rows = await getCommentRows(input.nodeId, db);
    const views = viewsOf(rows, live);
    const pending = await deps.readPending(ref, live.viewerLogin, draft, rows);
    if (live.target.headOid !== input.headOid)
      return {
        ok: false,
        code: "head_moved",
        preview: previewOf(
          views,
          live,
          pending,
          (await getSettings()).settings.defaultVerdict,
        ),
      };

    // 2. every comment, the verdict, the summary
    const active = views.filter((c) => c.state === "active");
    const blocked = blockedComments(active);
    if (blocked.length > 0)
      return {
        ok: false,
        code: "blocked",
        blocked,
        preview: previewOf(
          views,
          live,
          pending,
          (await getSettings()).settings.defaultVerdict,
        ),
      };
    const problem = verdictProblem(input.verdict, input.summary, active.length);
    if (problem) return { ok: false, code: "invalid_input", message: problem };

    // 3. mark sending (also the version check: a concurrent change makes this a conflict)
    const at = deps.now();
    await updateDraftVersioned(db, input.nodeId, input.expectedVersion, {
      submitState: "sending",
      submitStartedAt: at,
      submitHeadOid: input.headOid,
      submitCommentCount: active.length,
      verdict: input.verdict,
      summary: input.summary,
    });
    const settle = (state: "idle" | "unknown") =>
      db
        .update(reviewDrafts)
        .set({ submitState: state })
        .where(eq(reviewDrafts.nodeId, input.nodeId));

    // 4. my pending review on GitHub is replaced, only inside this confirmed submit
    try {
      if (pending) {
        await deps.deletePending(ref, pending.reviewId);
        await recordActivity(db, {
          kind: "pending_review_deleted",
          owner: draft.owner,
          repo: draft.repo,
          number: draft.number,
          what: "Deleted my pending review to replace it with the new one",
          where: `${draft.owner}/${draft.repo}#${draft.number}`,
          source: "user",
          detail: { reviewId: pending.reviewId },
        });
      }
    } catch (error) {
      await settle("idle");
      if (error instanceof GithubError)
        return { ok: false, code: error.code, github: error };
      throw error;
    }

    // 5. one review, one request
    try {
      const review = await deps.createReview(
        ref,
        {
          commitId: input.headOid,
          event: input.verdict,
          body: input.summary,
          comments: active.map((c) => ({
            path: c.path,
            body: postedBody(c),
            line: c.line,
            side: c.side,
            ...(c.startLine !== null && c.startLine !== c.line
              ? { startLine: c.startLine }
              : {}),
          })),
        },
        { anchors: live.anchors },
      );
      await finalize(
        db,
        draft,
        rows,
        review,
        input.verdict,
        input.summary,
        pending !== null,
        input.headOid,
        deps.now(),
      );
      return { ok: true, url: review.url };
    } catch (error) {
      if (error instanceof GithubError) {
        // An unknown outcome stays unknown until GitHub has been asked; anything else is definite.
        await settle(error.code === "outcome_unknown" ? "unknown" : "idle");
        return { ok: false, code: error.code, github: error };
      }
      await settle("unknown");
      logSafe("a review was sent but the result could not be recorded", error);
      return { ok: false, code: "outcome_unknown" };
    }
  } catch (error) {
    if (error instanceof ReviewStoreError) {
      return {
        ok: false,
        code:
          error.code === "head_moved"
            ? "head_moved"
            : error.code === "read_only"
              ? "read_only"
              : error.code === "not_found"
                ? "not_found"
                : "conflict",
      };
    }
    throw error;
  } finally {
    inFlight().delete(input.nodeId);
  }
}

/**
 * Settles a submit whose outcome is not known (research R8): ask GitHub for the review; found means it
 * was accepted, not found after the window means it was not and sending again is safe.
 */
export async function reconcileSubmit(
  nodeId: string,
  deps: SubmitDeps = defaultSubmitDeps(),
  db: Db = getDb(),
): Promise<{ state: "idle" | "sending" | "unknown"; url: string | null }> {
  const draft = await getDraftRow(nodeId, db);
  if (!draft || draft.submitState === "idle" || draft.state !== "open")
    return { state: "idle", url: draft?.submittedUrl ?? null };
  const at = deps.now();
  const started = draft.submitStartedAt ?? at;
  // A `sending` row nobody is working on (the server restarted) is an unknown outcome.
  if (
    draft.submitState === "sending" &&
    inFlight().has(nodeId) &&
    at.getTime() - started.getTime() < STALE_SENDING_MS
  )
    return { state: "sending", url: null };
  try {
    const live = await deps.readLive(refOf(draft));
    if (live.kind === "ended") {
      await closeDraft(nodeId, at, db);
      return { state: "idle", url: null };
    }
    const found = await deps.findSubmitted(refOf(draft), live.viewerLogin, {
      since: started,
      commitId: draft.submitHeadOid ?? live.target.headOid,
      commentCount: draft.submitCommentCount ?? 0,
    });
    if (found) {
      const rows = await getCommentRows(nodeId, db);
      await finalize(
        db,
        draft,
        rows,
        found,
        (draft.verdict as Verdict | null) ?? "COMMENT",
        draft.summary,
        false,
        draft.submitHeadOid ?? live.target.headOid,
        at,
      );
      return { state: "idle", url: found.url };
    }
    if (at.getTime() - started.getTime() >= RECONCILE_WINDOW_MS) {
      await db
        .update(reviewDrafts)
        .set({ submitState: "idle" })
        .where(eq(reviewDrafts.nodeId, nodeId));
      return { state: "idle", url: null };
    }
    return { state: "unknown", url: null };
  } catch (error) {
    logSafe("a submit could not be reconciled", error);
    return { state: "unknown", url: null };
  }
}
