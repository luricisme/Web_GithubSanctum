"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useResolve } from "./ResolveProvider";

// The tick that selects one comment (or finding) for Resolve with AI (feature 009, FR-002). It shows only on a
// pull request I wrote, from the same repository, once the panel has loaded; a resolved thread or a comment
// marked done has none, and nothing can be added past the limit of one run.
export function TargetCheckbox({
  refKey,
  label,
  className,
}: {
  refKey: string;
  /** What the person hears: "thread on src/a.ts line 4", "comment by reviewer-a". */
  label: string;
  className?: string;
}) {
  const ctx = useResolve();
  const id = useId();
  if (!ctx || !ctx.active) return null;
  const checked = ctx.selected.has(refKey);
  const full = !checked && ctx.selected.size >= ctx.limit;
  return (
    <span className={className ?? "inline-flex items-center gap-1.5"}>
      <Checkbox
        id={id}
        checked={checked}
        disabled={ctx.running || full}
        onCheckedChange={() => ctx.toggle(refKey)}
        data-testid="resolve-target"
        data-ref={refKey}
      />
      <Label htmlFor={id} className="text-xs text-ink-2">
        <span className="sr-only">Select {label} for </span>
        Resolve with AI
      </Label>
    </span>
  );
}
