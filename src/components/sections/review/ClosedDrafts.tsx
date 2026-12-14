"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { discardDraft } from "@/app/pr/review-actions";
import { Button } from "@/components/ui/button";
import { visibleEscapes } from "@/lib/pr/text";
import { SOURCE_LABELS } from "@/lib/review/limits";
import type { ClosedDraftView } from "@/lib/review/closed-drafts";
import { StatusNote } from "../setup/StatusNote";

// The read-only drafts of closed pull requests (spec FR-016): the comments as selectable plain text,
// when the pull request closed, the days left, and Discard (after a confirm that names the count).

function Draft({ draft }: { draft: ClosedDraftView }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const count = draft.comments.length;
  const discard = async () => {
    const what = `${count} unsent ${count === 1 ? "comment" : "comments"} on ${draft.owner}/${draft.repo}#${draft.number}`;
    if (!window.confirm(`Discard ${what}? This cannot be undone.`)) return;
    setBusy(true);
    const result = await discardDraft({ nodeId: draft.nodeId });
    setBusy(false);
    if (!result.ok) setError(result.message);
    else router.refresh();
  };
  return (
    <section
      aria-labelledby={`closed-${draft.nodeId}`}
      data-testid="closed-draft"
      className="flex flex-col gap-2 bw-hair border-rule bg-paper p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id={`closed-${draft.nodeId}`}
          className="m-0 text-base font-bold break-all text-ink"
        >
          {draft.owner}/{draft.repo}#{draft.number}
        </h2>
        <p className="m-0 text-xs text-muted">
          Closed{" "}
          <time dateTime={draft.closedAt}>{draft.closedAt.slice(0, 10)}</time> ·{" "}
          {draft.daysLeft} {draft.daysLeft === 1 ? "day" : "days"} left
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {draft.comments.map((comment) => (
          <li
            key={comment.id}
            className="bw-l-bar border-l-rule px-3 py-1 text-sm"
          >
            <p className="m-0 font-mono text-xs break-all text-muted">
              {visibleEscapes(comment.path)}:{comment.line} ·{" "}
              {SOURCE_LABELS[comment.source]}
            </p>
            <p className="m-0 break-words whitespace-pre-wrap text-ink">
              {comment.body}
            </p>
            {comment.suggestion !== null ? (
              <pre className="m-0 mt-1 overflow-x-auto bg-paper-2 p-2 font-mono text-xs">
                {comment.suggestion}
              </pre>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={discard}
        >
          Discard
        </Button>
      </div>
    </section>
  );
}

// Tests wait for data-hydrated before they act: a ref callback runs once the page is interactive.
const markHydrated = (element: HTMLDivElement | null) => {
  if (element) element.dataset.hydrated = "true";
};

export function ClosedDrafts({ drafts }: { drafts: ClosedDraftView[] }) {
  return (
    <div ref={markHydrated} className="flex flex-col gap-3">
      {drafts.length === 0 ? (
        <p className="m-0 text-sm text-muted">
          No drafts are kept. Everything you wrote was sent or discarded.
        </p>
      ) : (
        drafts.map((draft) => <Draft key={draft.nodeId} draft={draft} />)
      )}
    </div>
  );
}
