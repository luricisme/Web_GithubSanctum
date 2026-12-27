"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CURRENT_RING, threadDomId } from "@/lib/pr/dom";
import { suggestionLines } from "@/lib/pr/suggestion";
import { visibleEscapes } from "@/lib/pr/text";
import { commentDomId } from "@/lib/review/dom";
import {
  MAX_COMMENT,
  SOURCE_LABELS,
  type DeleteReason,
} from "@/lib/review/limits";
import type { DraftCommentView } from "@/lib/review/schema";
import { cn } from "@/lib/utils";
import { SuggestionBlock } from "../pr/SuggestionBlock";
import { ProposalSlot } from "../resolve/ProposalBox";
import { TargetCheckbox } from "../resolve/TargetCheckbox";
import { StatusNote } from "../setup/StatusNote";
import { DeleteReasons } from "./DeleteReasons";
import { SaveAsRuleDialog } from "./SaveAsRuleDialog";
import { useDraft } from "./DraftProvider";
import { useDraftActions } from "./useDraftActions";

// One comment of the draft review, under its line (spec FR-012, FR-013, FR-017, FR-018). It says who
// wrote it (AI suggestion, my comment, from a GitHub pending review) with a label and a border, never
// by colour alone; the severity and the rule are text. The comment text is shown as plain text with its
// line breaks kept, never as markup, and a suggested change as GitHub's "Suggested change". I can edit
// it in place, or delete it with a reason in one click; a deleted comment can be restored from the side
// panel until the review is sent.

const BADGE = {
  ai: "source-ai",
  mine: "source-mine",
  github_pending: "source-github",
} as const;

const SEVERITY: Record<NonNullable<DraftCommentView["severity"]>, string> = {
  blocker: "Blocker",
  major: "Major",
  minor: "Minor",
  nit: "Nit",
};

/** Moves focus to the box that follows `id` in the document, or the one before it. */
function focusNeighbour(id: number) {
  const boxes = Array.from(
    document.querySelectorAll<HTMLElement>("article[data-comment-id]"),
  ).filter((el) => el.getClientRects().length > 0);
  const at = boxes.findIndex((el) => el.dataset.commentId === String(id));
  const next = boxes[at + 1] ?? boxes[at - 1];
  if (next && next.dataset.commentId !== String(id)) next.focus();
}

export function DraftBox({
  comment,
  replaced,
  idPrefix = "",
}: {
  comment: DraftCommentView;
  /** The lines of the file that a suggested change would replace (the commented lines). */
  replaced: string[];
  idPrefix?: string;
}) {
  const { draft } = useDraft();
  const actions = useDraftActions();
  const id = useId();
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [body, setBody] = useState(comment.body);
  const [wantsSuggestion, setWantsSuggestion] = useState(
    comment.suggestion !== null,
  );
  const [suggestion, setSuggestion] = useState(comment.suggestion ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const editable = draft?.state === "open";
  const dirty =
    mode === "edit" &&
    (body !== comment.body ||
      (wantsSuggestion ? suggestion : null) !== comment.suggestion);

  // Leaving the page with unsaved text asks first (the browser's own prompt).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const startEdit = () => {
    setBody(comment.body);
    setWantsSuggestion(comment.suggestion !== null);
    setSuggestion(comment.suggestion ?? replaced.join("\n"));
    setError(null);
    setMode("edit");
    requestAnimationFrame(() => field.current?.focus());
  };

  const cancelEdit = () => {
    if (dirty && !window.confirm("Discard your changes to this comment?"))
      return;
    setError(null);
    setMode("view");
  };

  const save = async () => {
    if (body.trim() === "") {
      setError("The comment text cannot be empty.");
      return;
    }
    setSaving(true);
    const problem = await actions.edit(
      comment,
      body,
      wantsSuggestion ? suggestion : null,
    );
    setSaving(false);
    if (problem) setError(problem);
    else setMode("view");
  };

  const remove = async (reason: DeleteReason | undefined) => {
    setMode("view");
    const number = comment.id;
    const problem = await actions.remove(comment, reason);
    if (problem) setError(problem);
    else requestAnimationFrame(() => focusNeighbour(number));
  };

  return (
    <article
      id={commentDomId(comment.id, idPrefix)}
      data-comment-id={comment.id}
      data-source={comment.source}
      tabIndex={-1}
      aria-label={`${SOURCE_LABELS[comment.source]} on ${visibleEscapes(comment.path)} line ${comment.line}`}
      className={cn(
        `scroll-mt-16 ${CURRENT_RING}`,
        // The card around it is the margin note (NoteShell): no frame of its own.
        "w-full text-sm",
      )}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant={BADGE[comment.source]}>
          {SOURCE_LABELS[comment.source]}
        </Badge>
        {comment.severity ? (
          <Badge variant={comment.source === "ai" ? "source-ai" : "secondary"}>
            <span className="sr-only">Severity: </span>
            {SEVERITY[comment.severity]}
          </Badge>
        ) : null}
        {comment.source === "ai" || comment.rule ? (
          <span className="text-xs text-muted">
            {comment.rule
              ? `Rule: ${comment.rule.title}${comment.rule.setName ? ` (${comment.rule.setName})` : ""}`
              : "General practice"}
          </span>
        ) : null}
        {comment.edited ? (
          <span className="text-xs text-muted">Edited by you</span>
        ) : null}
        {draft?.mode === "self" ? (
          <span className="text-xs font-bold text-ink">
            Only for me, never posted
          </span>
        ) : null}
        {comment.stale ? (
          <span className="text-xs font-bold text-ink">
            Possibly out of date
          </span>
        ) : null}
        {comment.githubFlag === "changed_on_github" ? (
          <span className="text-xs font-bold text-ink">
            Changed on github.com since it was loaded (your text is kept)
          </span>
        ) : null}
        {comment.githubFlag === "missing_on_github" ? (
          <span className="text-xs font-bold text-ink">
            No longer in the pending review on github.com
          </span>
        ) : null}
        {comment.similarThreadId ? (
          <a
            className="text-xs text-accent underline hover:text-ink"
            href={`#${threadDomId(comment.similarThreadId)}`}
          >
            Similar thread exists
          </a>
        ) : null}
      </header>
      {comment.explanation ? (
        <p className="m-0 mt-1 text-base break-words whitespace-pre-wrap text-ink-2">
          {comment.explanation}
        </p>
      ) : null}

      {mode === "edit" ? (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-body`}>Comment text</Label>
            <Textarea
              id={`${id}-body`}
              ref={field}
              value={body}
              rows={4}
              maxLength={MAX_COMMENT}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  cancelEdit();
                }
              }}
            />
          </div>
          {comment.side === "RIGHT" ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <input
                  id={`${id}-sug`}
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={wantsSuggestion}
                  onChange={(event) => setWantsSuggestion(event.target.checked)}
                />
                <Label htmlFor={`${id}-sug`}>Suggest a change</Label>
              </div>
              {wantsSuggestion ? (
                <>
                  <Label htmlFor={`${id}-sugtext`} className="sr-only">
                    Replacement for the commented lines
                  </Label>
                  <Textarea
                    id={`${id}-sugtext`}
                    value={suggestion}
                    rows={3}
                    className="font-mono text-xs"
                    onChange={(event) => setSuggestion(event.target.value)}
                  />
                </>
              ) : null}
            </div>
          ) : null}
          {error ? <StatusNote kind="error">{error}</StatusNote> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={saving} onClick={save}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={cancelEdit}
            >
              Cancel
            </Button>
            <span className="text-xs text-muted">
              {body.length + (wantsSuggestion ? suggestion.length : 0)} of{" "}
              {MAX_COMMENT} characters
            </span>
          </div>
        </div>
      ) : (
        <>
          <p className="m-0 mt-1 text-base break-words whitespace-pre-wrap text-ink">
            {comment.body}
          </p>
          {comment.suggestion !== null ? (
            <SuggestionBlock
              removed={replaced}
              added={suggestionLines(comment.suggestion)}
            />
          ) : null}
          {error ? <StatusNote kind="error">{error}</StatusNote> : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SaveAsRuleDialog comment={comment} />
            {/* Feature 009: Fix with AI is only for the AI findings of my own self-review. */}
            {draft?.mode === "self" && comment.source === "ai" ? (
              <TargetCheckbox
                refKey={`finding:${comment.id}`}
                label={`the finding on ${visibleEscapes(comment.path)} line ${comment.line}`}
              />
            ) : null}
            {editable && mode !== "delete" ? (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-action="edit"
                  onClick={startEdit}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-action="delete"
                  onClick={() => setMode("delete")}
                >
                  {draft?.mode === "self" ? "Dismiss" : "Delete"}
                </Button>
              </>
            ) : null}
          </div>
          {editable && mode === "delete" ? (
            <DeleteReasons onChoose={remove} onCancel={() => setMode("view")} />
          ) : null}
          {draft?.mode === "self" && comment.source === "ai" ? (
            <ProposalSlot refKey={`finding:${comment.id}`} />
          ) : null}
        </>
      )}
    </article>
  );
}
