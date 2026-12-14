"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  DELETE_REASONS,
  DELETE_REASON_LABELS,
  type DeleteReason,
} from "@/lib/review/limits";

// Why a comment is being deleted, in one click: wrong, not relevant, duplicate, too minor, or skip
// (spec FR-018). The reason feeds the rule stats later; skipping is always fine. Focus goes to the
// first choice when this opens, and Escape skips the choice without deleting anything more.
export function DeleteReasons({
  onChoose,
  onCancel,
  label = "Delete",
}: {
  /** `undefined` is the Skip choice: delete without a reason. */
  onChoose: (reason: DeleteReason | undefined) => void;
  onCancel: () => void;
  label?: string;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={`Why ${label.toLowerCase()}?`}
      data-testid="delete-reasons"
      className="mt-2 flex flex-wrap items-center gap-2 text-xs"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <span className="text-muted">Why?</span>
      {DELETE_REASONS.map((reason, index) => (
        <Button
          key={reason}
          ref={index === 0 ? first : undefined}
          type="button"
          size="xs"
          variant="outline"
          onClick={() => onChoose(reason)}
        >
          {DELETE_REASON_LABELS[reason]}
        </Button>
      ))}
      <Button
        type="button"
        size="xs"
        variant="ghost"
        onClick={() => onChoose(undefined)}
      >
        Skip
      </Button>
      <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
        Keep it
      </Button>
    </div>
  );
}
