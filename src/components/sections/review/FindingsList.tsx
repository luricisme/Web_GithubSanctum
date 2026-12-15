"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { excerpt, visibleEscapes } from "@/lib/pr/text";
import { DELETE_REASON_LABELS, SOURCE_LABELS } from "@/lib/review/limits";
import type { DraftCommentView } from "@/lib/review/schema";
import { useFrame } from "../pr/PrFrame";
import { StatusNote } from "../setup/StatusNote";
import { useDraft } from "./DraftProvider";
import { ReanchorForm } from "./ReanchorForm";
import { useDraftActions } from "./useDraftActions";

// The draft review in the side panel (spec FR-012): every active comment with its file, line,
// severity and rule; selecting one jumps to its box in the diff, which the frame does. The diff stays
// the place to work; this is for finding your way around a long review.

const BADGE = {
  ai: "source-ai",
  mine: "source-mine",
  github_pending: "source-github",
} as const;

const byPlace = (a: DraftCommentView, b: DraftCommentView) =>
  a.path === b.path ? a.line - b.line || a.id - b.id : a.path < b.path ? -1 : 1;

function Item({ comment }: { comment: DraftCommentView }) {
  const { current, jump } = useFrame();
  const { draft } = useDraft();
  const [moving, setMoving] = useState(false);
  const key = `draft-${comment.id}`;
  return (
    <li className="m-0 list-none bw-b-hair border-b-rule">
      <button
        type="button"
        data-panel-entry={key}
        aria-current={current === key ? "true" : undefined}
        onClick={() =>
          jump({
            id: key,
            kind: "comment",
            target: String(comment.id),
            tab: "files",
          })
        }
        disabled={comment.notAnchored}
        className="block w-full cursor-pointer px-2 py-2 text-left text-sm hover:bg-paper-2 disabled:cursor-default aria-[current=true]:bw-l-bar aria-[current=true]:border-l-focus aria-[current=true]:bg-paper-2"
      >
        <span className="block font-mono text-xs break-all text-muted">
          {visibleEscapes(comment.path)}:{comment.line}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge variant={BADGE[comment.source]}>
            {SOURCE_LABELS[comment.source]}
          </Badge>
          {comment.severity ? (
            <span className="text-xs font-bold text-ink">
              {comment.severity}
            </span>
          ) : null}
          <span className="text-xs text-muted">
            {comment.rule ? comment.rule.title : "General practice"}
          </span>
        </span>
        <span className="mt-0.5 block break-words text-ink">
          {excerpt(comment.body, 80)}
        </span>
      </button>
      {comment.stale || comment.notAnchored ? (
        <div className="flex flex-col gap-1 px-2 pb-2 text-xs">
          {comment.notAnchored ? (
            <span className="font-bold text-ink" data-testid="not-anchored">
              Not anchored: its line is no longer in the current diff, so it
              cannot be sent
            </span>
          ) : (
            <span className="font-bold text-ink" data-testid="possibly-stale">
              Possibly out of date: made against an earlier version
            </span>
          )}
          {comment.notAnchored && draft?.state === "open" ? (
            moving ? (
              <ReanchorForm comment={comment} onDone={() => setMoving(false)} />
            ) : (
              <div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setMoving(true)}
                >
                  Re-anchor
                </Button>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function DeletedItem({
  comment,
  canRestore,
}: {
  comment: DraftCommentView;
  canRestore: boolean;
}) {
  const actions = useDraftActions();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="m-0 flex list-none flex-col gap-1 bw-b-hair border-b-rule px-2 py-2 text-sm">
      <span className="font-mono text-xs break-all text-muted">
        {visibleEscapes(comment.path)}:{comment.line}
      </span>
      <span className="break-words text-ink">{excerpt(comment.body, 80)}</span>
      {comment.deleteReason ? (
        <span className="text-xs text-muted">
          Reason: {DELETE_REASON_LABELS[comment.deleteReason]}
        </span>
      ) : null}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
      {canRestore ? (
        <div>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={async () => setError(await actions.restore(comment))}
          >
            Restore
          </Button>
        </div>
      ) : null}
    </li>
  );
}

export function FindingsList() {
  const { draft } = useDraft();
  const comments = draft?.comments ?? [];
  const active = comments.filter((c) => c.state === "active").sort(byPlace);
  const deleted = comments.filter((c) => c.state === "deleted").sort(byPlace);
  const self = draft?.mode === "self";
  return (
    <section
      aria-labelledby="draft-review-title"
      className="flex flex-col gap-1"
    >
      <h3 id="draft-review-title" className="m-0 text-sm font-bold text-ink">
        {self ? "Self-review" : "Draft review"} ({active.length})
      </h3>
      {active.length > 0 ? (
        <ul aria-label="Draft review comments" className="m-0 list-none p-0">
          {active.map((comment) => (
            <Item key={comment.id} comment={comment} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted">
          No draft comments yet. Run a review, or add your own on a line.
        </p>
      )}
      {deleted.length > 0 ? (
        <details className="mt-1" data-testid="deleted-list">
          <summary className="cursor-pointer text-sm font-bold text-ink">
            {self ? "Dismissed" : "Deleted"} ({deleted.length})
          </summary>
          <ul
            aria-label={self ? "Dismissed comments" : "Deleted comments"}
            className="m-0 list-none p-0"
          >
            {deleted.map((comment) => (
              <DeletedItem
                key={comment.id}
                comment={comment}
                canRestore={draft?.state === "open"}
              />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
