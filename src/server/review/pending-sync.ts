import { and, eq } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import { MAX_COMMENT } from "@/lib/review/limits";
import { getDb } from "@/server/db/client";
import { draftComments, reviewDrafts } from "@/server/db/schema";
import {
  fetchPendingReview,
  getConfiguredClient,
  type PendingReviewRead,
} from "@/server/github";
import { logSafe } from "@/server/log";
import {
  clean,
  ensureDraft,
  getCommentRows,
  getDraftRow,
  type CommentRow,
  type Db,
  type DraftRow,
} from "./store";
import type { PendingReview } from "./submit";

// A pending review of mine on github.com is brought into the local draft, never silently overwritten
// (specs/007-ai-review-line-comments/research.md R10, decision D4). Comments come in as `github_pending`
// by their GitHub id; my local text wins over GitHub's, and a difference is flagged, not applied. A
// comment that is no longer on GitHub is flagged too. Submitting later deletes whatever pending review
// exists and posts the whole draft as one review.

/** Whether what GitHub holds differs from what the draft imported earlier. */
export function pendingDiffers(
  read: PendingReviewRead,
  rows: readonly CommentRow[],
): boolean {
  const mine = rows.filter((r) => r.source === "github_pending");
  const known = new Map(mine.map((r) => [r.githubCommentId, r]));
  if (read.comments.some((c) => !known.has(c.nodeId))) return true;
  if (
    read.comments.some(
      (c) => known.get(c.nodeId)?.originalBody !== clean(c.body),
    )
  )
    return true;
  const onGithub = new Set(read.comments.map((c) => c.nodeId));
  return mine.some(
    (r) => r.githubCommentId !== null && !onGithub.has(r.githubCommentId),
  );
}

/**
 * Puts the pending review into the draft: new comments in, changed ones flagged, vanished ones flagged,
 * and its summary offered when mine is empty. Returns how many comments it added.
 */
export async function importPendingReview(
  nodeId: string,
  ref: PrRef,
  read: PendingReviewRead | null,
  db: Db = getDb(),
): Promise<number> {
  const existing = await getDraftRow(nodeId, db);
  if (!read && !existing) return 0;
  if (existing && existing.state !== "open") return 0;
  if (existing?.mode === "self") return 0;
  if (!read) {
    // Nothing pending any more: what was imported earlier is flagged, not deleted.
    await db
      .update(draftComments)
      .set({ githubFlag: "missing_on_github" })
      .where(
        and(
          eq(draftComments.nodeId, nodeId),
          eq(draftComments.source, "github_pending"),
        ),
      );
    return 0;
  }
  if (read.comments.length === 0 && read.body.trim() === "" && !existing)
    return 0;
  await ensureDraft(nodeId, ref, "review", db);
  const rows = await getCommentRows(nodeId, db);
  const known = new Map(
    rows
      .filter((r) => r.githubCommentId)
      .map((r) => [r.githubCommentId as string, r]),
  );
  let added = 0;
  for (const c of read.comments) {
    const body = clean(c.body);
    if (body.trim() === "" || body.length > MAX_COMMENT) continue;
    const have = known.get(c.nodeId);
    if (!have) {
      await db.insert(draftComments).values({
        nodeId,
        source: "github_pending",
        path: c.path,
        side: c.side,
        line: c.line,
        startLine: c.startLine,
        anchoredOid: c.commitId,
        explanation: "",
        body,
        originalBody: body,
        githubCommentId: c.nodeId,
      });
      added += 1;
    } else {
      const differs = have.originalBody !== body;
      const flag = differs ? "changed_on_github" : null;
      if (have.githubFlag !== flag)
        await db
          .update(draftComments)
          .set({ githubFlag: flag })
          .where(eq(draftComments.id, have.id));
    }
  }
  const onGithub = new Set(read.comments.map((c) => c.nodeId));
  for (const row of rows) {
    if (
      row.source === "github_pending" &&
      row.githubCommentId &&
      !onGithub.has(row.githubCommentId) &&
      row.githubFlag !== "missing_on_github"
    )
      await db
        .update(draftComments)
        .set({ githubFlag: "missing_on_github" })
        .where(eq(draftComments.id, row.id));
  }
  // The pending review's own summary is offered once, when I have written none.
  if (read.body.trim() !== "" && (existing?.summary ?? "") === "")
    await db
      .update(reviewDrafts)
      .set({ summary: clean(read.body) })
      .where(
        and(eq(reviewDrafts.nodeId, nodeId), eq(reviewDrafts.summary, "")),
      );
  return added;
}

/** The read the Submit pipeline uses: my pending review and whether it differs from the draft's copy. */
export async function readPendingForSubmit(
  ref: PrRef,
  viewerLogin: string,
  _draft: DraftRow,
  rows: CommentRow[],
): Promise<PendingReview | null> {
  const client = getConfiguredClient();
  if (!client) return null;
  const read = await fetchPendingReview(client, ref, viewerLogin);
  return read
    ? { reviewId: read.reviewId, differs: pendingDiffers(read, rows) }
    : null;
}

/**
 * For the PR page: when GitHub can be reached, load my pending review into the draft. A failure is logged
 * and the draft is shown as it is (the page never breaks because of this).
 */
export async function syncPendingForPage(
  nodeId: string,
  ref: PrRef,
  viewerLogin: string,
): Promise<void> {
  try {
    const client = getConfiguredClient();
    if (!client) return;
    await importPendingReview(
      nodeId,
      ref,
      await fetchPendingReview(client, ref, viewerLogin),
    );
  } catch (error) {
    logSafe("the pending review could not be loaded into the draft", error);
  }
}
