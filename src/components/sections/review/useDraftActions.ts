"use client";

import { useRouter } from "next/navigation";
import {
  addComment,
  deleteComment,
  editComment,
  reanchorComment,
  restoreComment,
} from "@/app/pr/review-actions";
import type { DeleteReason } from "@/lib/review/limits";
import type { DraftCommentView } from "@/lib/review/schema";
import { useDraft } from "./DraftProvider";

// What the draft boxes do (specs/007-ai-review-line-comments/contracts/review-actions.md). Each action
// shows its result at once in the browser's draft, asks the server, and either takes the server's row
// or puts things back and says why. The derived marks (`stale`, `notAnchored`) belong to the page's
// last look at GitHub, so a server answer keeps the ones the browser already had.
//
// Every function returns `null` on success or a sentence for the person.

export type Placement = {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  startLine?: number;
};

const keepDerived = (
  server: DraftCommentView,
  before: DraftCommentView | undefined,
): DraftCommentView => ({
  ...server,
  stale: before?.stale ?? server.stale,
  notAnchored: before?.notAnchored ?? server.notAnchored,
});

export function useDraftActions() {
  const { store, headOid, pr } = useDraft();
  const router = useRouter();
  const find = (id: number) =>
    store.getDraft()?.comments.find((c) => c.id === id);

  /** A conflict means the row changed elsewhere: take what the server has and say so. */
  const onFailure = (result: { code: string; message: string }) => {
    if (
      result.code === "conflict" ||
      result.code === "not_found" ||
      result.code === "read_only"
    )
      router.refresh();
    return result.message;
  };

  return {
    async edit(
      comment: DraftCommentView,
      body: string,
      suggestion: string | null,
    ): Promise<string | null> {
      const before = comment;
      store.upsertComment({ ...comment, body, suggestion });
      const result = await editComment({
        id: comment.id,
        body,
        suggestion,
        expectedVersion: comment.version,
      });
      if (!result.ok) {
        store.upsertComment(before);
        return onFailure(result);
      }
      store.upsertComment(
        keepDerived(result.comment, find(comment.id) ?? before),
      );
      return null;
    },

    async remove(
      comment: DraftCommentView,
      reason?: DeleteReason,
    ): Promise<string | null> {
      const before = comment;
      const previous = store.lastDeleted;
      store.upsertComment({
        ...comment,
        state: "deleted",
        deleteReason: reason ?? null,
      });
      store.noteDeleted(comment.id);
      const answer = deleteComment({
        id: comment.id,
        reason,
        expectedVersion: comment.version,
      }).finally(() => store.deleting.delete(comment.id));
      store.deleting.set(comment.id, answer);
      const result = await answer;
      if (!result.ok) {
        store.upsertComment(before);
        if (store.lastDeleted === comment.id) store.noteDeleted(previous);
        return onFailure(result);
      }
      store.upsertComment(keepDerived(result.comment, before));
      return null;
    },

    async restore(comment: DraftCommentView): Promise<string | null> {
      // A delete still on its way changes the version to send, or fails and leaves nothing to restore.
      await store.deleting.get(comment.id)?.catch(() => {});
      const before = find(comment.id) ?? comment;
      if (before.state !== "deleted") return null;
      store.upsertComment({ ...before, state: "active", deleteReason: null });
      const result = await restoreComment({
        id: before.id,
        expectedVersion: before.version,
      });
      if (!result.ok) {
        store.upsertComment(before);
        return onFailure(result);
      }
      store.upsertComment(keepDerived(result.comment, before));
      return null;
    },

    /** Moves a comment to another line of the current diff; the server checks the line against GitHub's diff now. */
    async reanchor(
      comment: DraftCommentView,
      placement: Placement,
    ): Promise<string | null> {
      const result = await reanchorComment({
        id: comment.id,
        headOid,
        path: placement.path,
        side: placement.side,
        line: placement.line,
        startLine: placement.startLine,
        expectedVersion: comment.version,
      });
      if (!result.ok) return onFailure(result);
      // It was just anchored to the head the page shows, so it is neither stale nor missing from the diff.
      store.upsertComment({
        ...result.comment,
        stale: false,
        notAnchored: false,
      });
      router.refresh();
      return null;
    },

    async add(
      placement: Placement,
      body: string,
      suggestion: string | null,
    ): Promise<string | null> {
      const result = await addComment({
        ref: { owner: pr.owner, repo: pr.repo, number: pr.number },
        nodeId: pr.nodeId,
        headOid,
        path: placement.path,
        side: placement.side,
        line: placement.line,
        startLine: placement.startLine,
        body,
        suggestion: suggestion ?? undefined,
      });
      if (!result.ok) return onFailure(result);
      store.addComment(result.comment, result.draft);
      return null;
    },
  };
}
