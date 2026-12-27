"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import {
  setAlsoResolveDefault,
  setKeepReviewed,
  setScope,
} from "@/app/setup/actions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ScopeMode } from "@/lib/settings/schema";
import { StatusNote } from "./StatusNote";

const OPTIONS: { value: ScopeMode; label: string; hint: string }[] = [
  {
    value: "all_except_hidden",
    label: "All, except hidden",
    hint: "Every repository you can access is shown unless you hide it.",
  },
  {
    value: "only_selected",
    label: "Only selected",
    hint: "Only the repositories and owners you select are shown.",
  },
];

// The scope radio group and the "keep reviewed" switch; each saves as soon as it changes.
export function ScopeControls({
  mode: savedMode,
  keepReviewed: savedKeep,
  alsoResolve: savedAlso,
}: {
  mode: ScopeMode;
  keepReviewed: boolean;
  alsoResolve: boolean;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Show the choice at once; it reverts by itself if the save fails.
  const [mode, showMode] = useOptimistic(savedMode);
  const [keepReviewed, showKeep] = useOptimistic(savedKeep);
  const [alsoResolve, showAlso] = useOptimistic(savedAlso);

  function save(action: () => Promise<{ ok: boolean; message?: string }>) {
    startTransition(async () => {
      const result = await action();
      setError(
        result.ok ? null : (result.message ?? "That could not be saved."),
      );
    });
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-sm font-bold">Which repositories</legend>
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 text-sm"
          >
            <input
              type="radio"
              name={`${id}-scope`}
              value={option.value}
              checked={mode === option.value}
              disabled={pending}
              onChange={() =>
                save(() => {
                  showMode(option.value);
                  return setScope({ mode: option.value });
                })
              }
              className="mt-1 size-4 accent-(--color-ink)"
            />
            <span>
              <span className="block font-medium">{option.label}</span>
              <span className="block text-xs text-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex items-start gap-3">
        <Switch
          id={`${id}-keep`}
          checked={keepReviewed}
          disabled={pending}
          onChange={(event) =>
            save(() => {
              showKeep(event.target.checked);
              return setKeepReviewed({ enabled: event.target.checked });
            })
          }
        />
        <div>
          <Label htmlFor={`${id}-keep`}>
            Keep reviewed PRs with new changes
          </Label>
          <p className="m-0 text-xs text-muted">
            A pull request you already reviewed stays in the list when its
            author pushes new commits.
          </p>
        </div>
      </div>

      <div className="flex items-start gap-3">
        <Switch
          id={`${id}-also`}
          checked={alsoResolve}
          disabled={pending}
          onChange={(event) =>
            save(() => {
              showAlso(event.target.checked);
              return setAlsoResolveDefault({ enabled: event.target.checked });
            })
          }
        />
        <div>
          <Label htmlFor={`${id}-also`}>
            Pre-tick &ldquo;also resolve thread&rdquo; when I reply
          </Label>
          <p className="m-0 text-xs text-muted">
            In Resolve with AI, the reply step offers to resolve each thread
            too. A reply that only explains why nothing changed is never
            pre-ticked.
          </p>
        </div>
      </div>

      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
    </div>
  );
}
