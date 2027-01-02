import { eq } from "drizzle-orm";
import {
  MAX_COMMENT,
  MAX_SUMMARY,
  type DeleteReason,
} from "@/lib/review/limits";
import { getDb } from "@/server/db/client";
import { draftComments, reviewDrafts } from "@/server/db/schema";
import { recordUnposted, recordDeleted, recordRestored } from "./outcomes";
import {
  ReviewStoreError,
  clean,
  ensureDraft,
  getCommentRow,
  getCommentRows,
  getDraftRow,
  insertComments,
  requireOpen,
  updateCommentVersioned,
  updateDraftVersioned,
  type CommentRow,
  type Db,
  type DraftRow,
  type PrIdentity,
  type Tx,
} from "./store";

// What I do to a draft (specs/007-ai-review-line-comments/contracts/review-actions.md, "Draft"): edit,
// delete with an optional reason, restore, add my own, move a comment to another line, set the verdict
// and the summary, discard. Every change names the version it read; every one refuses a draft that is
// not open (`read_only`). Nothing here talks to GitHub: the caller that needs the live diff has already
// built the `isAnchored` check and passes it in.

export type Placement = {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  startLine?: number | null;
};

/** True when the placement can carry a comment on the diff the caller validated against. */
export type AnchorCheck = (placement: Placement) => boolean;

function checkText(
  body: string,
  suggestion: string | null,
  side: "LEFT" | "RIGHT",
) {
  if (body.trim() === "" || body.length > MAX_COMMENT)
    throw new ReviewStoreError("invalid");
  if (suggestion !== null) {
    if (side !== "RIGHT") throw new ReviewStoreError("invalid");
    if (suggestion.length > MAX_COMMENT) throw new ReviewStoreError("invalid");
  }
  // The suggestion block is part of the posted body, so both count toward GitHub's limit.
  if (body.length + (suggestion?.length ?? 0) > MAX_COMMENT)
    throw new ReviewStoreError("invalid");
}

async function draftOf(comment: CommentRow, db: Db | Tx): Promise<DraftRow> {
  return requireOpen(comment.nodeId, db);
}

/** A comment of mine, added on a line of the diff the caller validated; creates the draft on first use. */
export async function addMineComment(
  input: {
    nodeId: string;
    ref: PrIdentity;
    headOid: string;
    placement: Placement;
    body: string;
    suggestion?: string | null;
  },
  isAnchored: AnchorCheck,
  db: Db = getDb(),
): Promise<CommentRow> {
  const body = clean(input.body);
  const suggestion = input.suggestion == null ? null : clean(input.suggestion);
  checkText(body, suggestion, input.placement.side);
  if (!isAnchored(input.placement)) throw new ReviewStoreError("invalid");
  await ensureDraft(input.nodeId, input.ref, "review", db);
  const [row] = await insertComments(
    input.nodeId,
    [
      {
        source: "mine",
        path: input.placement.path,
        side: input.placement.side,
        line: input.placement.line,
        startLine: input.placement.startLine ?? null,
        anchoredOid: input.headOid,
        body,
        suggestion,
      },
    ],
    db,
  );
  return row;
}

export async function editComment(
  input: {
    id: number;
    expectedVersion: number;
    body: string;
    suggestion?: string | null;
  },
  db: Db = getDb(),
): Promise<CommentRow> {
  return db.transaction(async (tx) => {
    const current = await getCommentRow(input.id, tx);
    if (!current) throw new ReviewStoreError("not_found");
    await draftOf(current, tx);
    const body = clean(input.body);
    // `undefined` keeps the suggestion as it is; `null` removes it.
    const suggestion =
      input.suggestion === undefined
        ? current.suggestion
        : input.suggestion === null
          ? null
          : clean(input.suggestion);
    checkText(body, suggestion, current.side as "LEFT" | "RIGHT");
    return updateCommentVersioned(tx, input.id, input.expectedVersion, {
      body,
      suggestion,
      edited:
        body !== current.originalBody ||
        suggestion !== current.originalSuggestion,
    });
  });
}

export async function deleteComment(
  input: { id: number; expectedVersion: number; reason?: DeleteReason },
  db: Db = getDb(),
): Promise<CommentRow> {
  return db.transaction(async (tx) => {
    const current = await getCommentRow(input.id, tx);
    if (!current) throw new ReviewStoreError("not_found");
    const draft = await draftOf(current, tx);
    const row = await updateCommentVersioned(
      tx,
      input.id,
      input.expectedVersion,
      {
        state: "deleted",
        deleteReason: input.reason ?? null,
        deletedAt: new Date(),
      },
    );
    await recordDeleted(tx, draft, row, input.reason ?? null);
    return row;
  });
}

export async function restoreComment(
  input: { id: number; expectedVersion: number },
  db: Db = getDb(),
): Promise<CommentRow> {
  return db.transaction(async (tx) => {
    const current = await getCommentRow(input.id, tx);
    if (!current) throw new ReviewStoreError("not_found");
    await draftOf(current, tx);
    const row = await updateCommentVersioned(
      tx,
      input.id,
      input.expectedVersion,
      {
        state: "active",
        deleteReason: null,
        deletedAt: null,
      },
    );
    await recordRestored(tx, row);
    return row;
  });
}

/** Moves a comment to another line of the current diff (the caller validated it). */
export async function reanchorComment(
  input: {
    id: number;
    expectedVersion: number;
    headOid: string;
    placement: Placement;
  },
  isAnchored: AnchorCheck,
  db: Db = getDb(),
): Promise<CommentRow> {
  return db.transaction(async (tx) => {
    const current = await getCommentRow(input.id, tx);
    if (!current) throw new ReviewStoreError("not_found");
    await draftOf(current, tx);
    if (current.suggestion !== null && input.placement.side !== "RIGHT")
      throw new ReviewStoreError("invalid");
    if (!isAnchored(input.placement)) throw new ReviewStoreError("invalid");
    return updateCommentVersioned(tx, input.id, input.expectedVersion, {
      path: input.placement.path,
      side: input.placement.side,
      line: input.placement.line,
      startLine: input.placement.startLine ?? null,
      anchoredOid: input.headOid,
    });
  });
}

/** The verdict and the summary being worked on in the Submit dialog; a self-review has neither. */
export async function setDraftFields(
  input: {
    nodeId: string;
    expectedVersion: number;
    verdict?: "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
    summary?: string;
  },
  db: Db = getDb(),
): Promise<DraftRow> {
  return db.transaction(async (tx) => {
    const draft = await requireOpen(input.nodeId, tx);
    if (draft.mode === "self" && input.verdict !== undefined)
      throw new ReviewStoreError("invalid");
    const summary =
      input.summary === undefined ? undefined : clean(input.summary);
    if (summary !== undefined && summary.length > MAX_SUMMARY)
      throw new ReviewStoreError("invalid");
    return updateDraftVersioned(tx, input.nodeId, input.expectedVersion, {
      ...(input.verdict !== undefined ? { verdict: input.verdict } : {}),
      ...(summary !== undefined ? { summary } : {}),
    });
  });
}

/**
 * Throws the draft away (Discard on a closed PR's draft, or starting over). Findings that were never
 * posted or deleted are recorded as `left_unposted`. A draft that is sending is never discarded.
 */
export async function discardDraft(
  nodeId: string,
  db: Db = getDb(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const draft = await getDraftRow(nodeId, tx);
    if (!draft) return;
    if (draft.submitState === "sending") throw new ReviewStoreError("conflict");
    if (draft.state !== "submitted")
      await recordUnposted(tx, draft, await getCommentRows(nodeId, tx));
    await tx.delete(reviewDrafts).where(eq(reviewDrafts.nodeId, nodeId));
  });
}

/**
 * Starting the AI part over (research R19): the AI comments of earlier runs go, deleted ones too, so the
 * new run is not held back by them. An edited one stays unless it was deleted.
 */
export async function removeEarlierAiComments(
  nodeId: string,
  db: Db = getDb(),
): Promise<number> {
  return db.transaction(async (tx) => {
    const draft = await requireOpen(nodeId, tx);
    const rows = (await getCommentRows(nodeId, tx)).filter(
      (c) => c.source === "ai" && (c.state === "deleted" || !c.edited),
    );
    await recordUnposted(tx, draft, rows, "replaced");
    for (const row of rows)
      await tx.delete(draftComments).where(eq(draftComments.id, row.id));
    return rows.length;
  });
}
