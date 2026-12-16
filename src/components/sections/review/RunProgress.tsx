"use client";

import { Button } from "@/components/ui/button";
import type { RunStatusView } from "@/lib/review/schema";

const STAGE: Record<string, string> = {
  issues: "Loading linked issues",
  worktree: "Preparing a separate copy of the pull request",
  clone: "Cloning the repository into your repos folder",
  reviewing: "Copilot is reviewing",
  finishing: "Finishing",
};

// The stages of a running review, the batch it is on, and Cancel. The bar is static (no animation),
// so there is nothing to switch off under prefers-reduced-motion; its meaning is also in the text.
export function RunProgress({
  status,
  cancelling,
  onCancel,
}: {
  status: RunStatusView;
  cancelling: boolean;
  onCancel: () => void;
}) {
  const known = status.batches > 0;
  const done = known ? Math.max(0, status.batch - 1) : 0;
  return (
    <div className="flex flex-col gap-2" data-testid="run-progress">
      <p className="m-0 text-sm text-ink" role="status">
        {STAGE[status.stage] ?? "Working"}
        {known && status.stage === "reviewing"
          ? `: batch ${status.batch} of ${status.batches}`
          : ""}
        {status.keptCount > 0
          ? ` · ${status.keptCount} ${status.keptCount === 1 ? "finding" : "findings"} so far`
          : ""}
      </p>
      {known ? (
        <div
          role="progressbar"
          aria-label="Review progress"
          aria-valuemin={0}
          aria-valuemax={status.batches}
          aria-valuenow={done}
          className="h-2 w-full max-w-md bw-hair border-ink-rule bg-paper-2"
        >
          <div
            className="h-full bg-accent"
            style={{ width: `${(done / status.batches) * 100}%` }}
          />
        </div>
      ) : null}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={cancelling}
          onClick={onCancel}
        >
          {cancelling ? "Cancelling…" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}
