"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { DraftCommentView } from "@/lib/review/schema";
import { StatusNote } from "../setup/StatusNote";
import { useDraftActions } from "./useDraftActions";

// A comment whose line is no longer in the current diff cannot be sent (spec US5). Here it is moved to
// another line of the diff as it is now, or the caller drops it. The server checks the new place against
// the diff GitHub shows at that moment, so a wrong line is refused with a sentence, not saved.
export function ReanchorForm({
  comment,
  onDone,
}: {
  comment: DraftCommentView;
  onDone: () => void;
}) {
  const id = useId();
  const actions = useDraftActions();
  const [line, setLine] = useState(String(comment.line));
  const [side, setSide] = useState<"LEFT" | "RIGHT">(comment.side);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const move = async () => {
    const number = Number(line);
    if (!Number.isInteger(number) || number < 1) {
      setError("Enter a line number of the current diff.");
      return;
    }
    setBusy(true);
    const problem = await actions.reanchor(comment, {
      path: comment.path,
      side,
      line: number,
    });
    setBusy(false);
    if (problem) setError(problem);
    else onDone();
  };

  return (
    <form
      aria-label="Move this comment to another line"
      data-testid="reanchor-form"
      className="mt-1 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void move();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-line`}>New line</Label>
        <Input
          id={`${id}-line`}
          inputMode="numeric"
          value={line}
          className="h-8 w-24"
          onChange={(event) => setLine(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-side`}>Side</Label>
        <Select
          id={`${id}-side`}
          value={side}
          className="h-8 w-32"
          disabled={comment.suggestion !== null}
          onChange={(event) => setSide(event.target.value as "LEFT" | "RIGHT")}
        >
          <option value="RIGHT">New side</option>
          <option value="LEFT">Old side</option>
        </Select>
      </div>
      <Button type="submit" size="sm" disabled={busy}>
        {busy ? "Moving…" : "Move"}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onDone}>
        Cancel
      </Button>
      {error ? (
        <div className="w-full">
          <StatusNote kind="error">{error}</StatusNote>
        </div>
      ) : null}
    </form>
  );
}
