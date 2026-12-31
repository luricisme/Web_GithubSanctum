import { eq } from "drizzle-orm";
import { findingOutcomes } from "@/server/db/schema";
import {
  recordFindingOutcome,
  removeProvisionalOutcome,
} from "@/server/activity/record";
import type { CommentRow, DraftRow, Db, Tx } from "./store";

// What became of each AI finding (specs/007-ai-review-line-comments/data-model.md, `finding_outcomes`):
// the rows feature 009 turns into rule stats. No comment text is ever written. A delete or a dismiss
// writes a provisional row that a restore removes; the row is final once the review is submitted or the
// draft is discarded. My own comments and comments imported from GitHub have no outcome: they are not
// findings.

const outcomeBase = (
  draft: Pick<DraftRow, "owner" | "repo" | "number">,
  comment: CommentRow,
) => ({
  runId: comment.runId,
  commentId: comment.id,
  owner: draft.owner,
  repo: draft.repo,
  number: draft.number,
  ruleTitle: comment.ruleTitle,
  ruleSetName: comment.ruleSetName,
  severity: comment.severity,
  edited: comment.edited,
});

/** A finding was deleted (or, on my own PR, dismissed), with the reason if I gave one. */
export async function recordDeleted(
  db: Db | Tx,
  draft: DraftRow,
  comment: CommentRow,
  reason: string | null,
): Promise<void> {
  if (comment.source !== "ai") return;
  await removeProvisionalOutcome(db, comment.id);
  await recordFindingOutcome(db, {
    ...outcomeBase(draft, comment),
    outcome: draft.mode === "self" ? "dismissed" : "deleted",
    reason,
  });
}

export async function recordRestored(
  db: Db | Tx,
  comment: CommentRow,
): Promise<void> {
  if (comment.source !== "ai") return;
  await removeProvisionalOutcome(db, comment.id);
}

/**
 * The draft ends without being sent (discarded, or started over): every AI finding that has no
 * outcome yet is `left_unposted`, or `replaced` when the user asked for the AI part to start over.
 */
export async function recordUnposted(
  db: Db | Tx,
  draft: DraftRow,
  comments: CommentRow[],
  outcome: "left_unposted" | "replaced" = "left_unposted",
): Promise<void> {
  for (const comment of comments) {
    if (comment.source !== "ai") continue;
    const [existing] = await db
      .select({ id: findingOutcomes.id })
      .from(findingOutcomes)
      .where(eq(findingOutcomes.commentId, comment.id))
      .limit(1);
    if (existing && comment.state === "deleted") continue; // its `deleted` row stands
    await recordFindingOutcome(db, {
      ...outcomeBase(draft, comment),
      outcome,
      reason: null,
    });
  }
}
