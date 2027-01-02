"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_COMMENT } from "@/lib/review/limits";
import { cn } from "@/lib/utils";
import { StatusNote } from "../setup/StatusNote";
import { useDraftActions, type Placement } from "./useDraftActions";

// A new comment of mine on a line or a range of lines (spec FR-019, FR-020). Text, and optionally a
// suggested change on the new side (a suggestion needs a changed or added line, so the choice is not
// offered for the old side). An empty comment is refused with the field named. Escape cancels, asking
// first when there is text. Nothing leaves the machine: it becomes a comment of the draft.
export function Composer({
  placement,
  replaced,
  onClose,
}: {
  placement: Placement;
  /** The code lines the comment covers, offered as the starting text of a suggestion. */
  replaced: string[];
  onClose: () => void;
}) {
  const id = useId();
  const actions = useDraftActions();
  const [body, setBody] = useState("");
  const [wantsSuggestion, setWantsSuggestion] = useState(false);
  // Until it is typed in, the suggestion follows the lines: the range can change while the box is open.
  const [typed, setSuggestion] = useState<string | null>(null);
  const suggestion = typed ?? replaced.join("\n");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const dirty = body !== "" || wantsSuggestion;
  useEffect(() => field.current?.focus(), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const where =
    placement.startLine !== undefined && placement.startLine !== placement.line
      ? `lines ${placement.startLine} to ${placement.line}`
      : `line ${placement.line}`;
  const side = placement.side === "LEFT" ? "old side" : "new side";

  const cancel = () => {
    if (dirty && !window.confirm("Discard this comment?")) return;
    onClose();
  };

  const save = async () => {
    if (body.trim() === "") {
      setError("Write the comment text first: it cannot be empty.");
      field.current?.focus();
      return;
    }
    setSaving(true);
    const problem = await actions.add(
      placement,
      body,
      wantsSuggestion ? suggestion : null,
    );
    setSaving(false);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <form
      data-testid="composer"
      aria-label={`New comment on ${where}`}
      className={cn(
        "my-1 flex w-full max-w-prose flex-col gap-2 rounded-card bw-hair border-rule bg-paper-3 p-3 text-base shadow-soft",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-body`}>
          Comment on {where} ({side})
        </Label>
        <Textarea
          id={`${id}-body`}
          ref={field}
          value={body}
          rows={3}
          maxLength={MAX_COMMENT}
          aria-invalid={error !== null && body.trim() === ""}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
      {placement.side === "RIGHT" ? (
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
                className="font-mono text-sm"
                onChange={(event) => setSuggestion(event.target.value)}
              />
            </>
          ) : null}
        </div>
      ) : (
        <p className="m-0 text-xs text-muted">
          A suggested change needs a changed or added line on the new side.
        </p>
      )}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Add comment"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
