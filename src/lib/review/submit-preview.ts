import { MAX_COMMENT, VERDICTS, type Verdict } from "./limits";
import type { DraftCommentView } from "./schema";

// The rules of the Submit step that need no GitHub and no database (spec FR-024 to FR-028): which
// verdicts are allowed, which comments cannot go yet, and the exact text a comment is posted with. Pure.

/** With no comment only Approve makes sense; otherwise all three. */
export function verdictOptions(commentCount: number): Verdict[] {
  return commentCount === 0 ? ["APPROVE"] : [...VERDICTS];
}

/** Why a verdict and a summary cannot be sent, or null when they can. */
export function verdictProblem(
  verdict: Verdict,
  summary: string,
  commentCount: number,
): string | null {
  if (!verdictOptions(commentCount).includes(verdict))
    return "With no comments, the only verdict that can be sent is Approve.";
  if (
    verdict === "REQUEST_CHANGES" &&
    summary.trim() === "" &&
    commentCount === 0
  )
    return "Requesting changes needs a summary or at least one comment.";
  return null;
}

/** A fence longer than any run of backticks in the suggestion, so the block cannot be closed early. */
function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  return "`".repeat(Math.max(3, longest + 1));
}

/** The exact text GitHub receives for one comment: the text, then its suggestion as a suggestion block. */
export function postedBody(
  comment: Pick<DraftCommentView, "body" | "suggestion">,
): string {
  if (comment.suggestion === null) return comment.body;
  const fence = fenceFor(comment.suggestion);
  return `${comment.body}\n\n${fence}suggestion\n${comment.suggestion}\n${fence}`;
}

export type Blocked = {
  commentId: number;
  reason: "not_anchored" | "too_long" | "empty";
};

/** The active comments that cannot be sent as they are. Deleted comments are left out of the review. */
export function blockedComments(
  comments: readonly DraftCommentView[],
): Blocked[] {
  const blocked: Blocked[] = [];
  for (const comment of comments) {
    if (comment.state !== "active") continue;
    if (comment.body.trim() === "")
      blocked.push({ commentId: comment.id, reason: "empty" });
    else if (postedBody(comment).length > MAX_COMMENT)
      blocked.push({ commentId: comment.id, reason: "too_long" });
    else if (comment.notAnchored)
      blocked.push({ commentId: comment.id, reason: "not_anchored" });
  }
  return blocked;
}
