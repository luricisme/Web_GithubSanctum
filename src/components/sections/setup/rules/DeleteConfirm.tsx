"use client";

import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

// A two-step delete, inline: the first press shows a sentence that names what goes away; only the
// second press deletes (spec US1, scenario 7). The sentence is announced (role="alert").
export function DeleteConfirm({
  label,
  question,
  pending,
  onConfirm,
}: {
  /** The accessible name of the first button, for example `Delete rule set Mine`. */
  label: string;
  question: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        onClick={() => setAsking(true)}
      >
        <Trash2Icon aria-hidden="true" />
        Delete
      </Button>
    );
  return (
    <span
      role="alert"
      data-delete-confirm
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span>{question}</span>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={onConfirm}
      >
        Delete
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setAsking(false)}
      >
        Cancel
      </Button>
    </span>
  );
}
