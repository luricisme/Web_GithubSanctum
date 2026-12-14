"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ModelInfo } from "@/lib/ai/types";

type Flow = "review" | "resolve";

// The two defaults, each limited to the ticked models that can be used. A saved default that Copilot
// no longer offers stays visible, marked, so the screen never hides what is stored.
export function DefaultsForm({
  usable,
  names,
  values,
  suggestion,
  disabled,
  onChange,
  onSuggest,
}: {
  usable: Pick<ModelInfo, "id" | "name">[];
  /** The names of models that are stored but not usable (id to name or id). */
  names: Record<string, string>;
  values: Record<Flow, string | null>;
  suggestion: Pick<ModelInfo, "id" | "name"> | null;
  disabled: boolean;
  onChange: (flow: Flow, id: string | null) => void;
  onSuggest: () => void;
}) {
  const id = useId();
  const field = (flow: Flow, label: string) => {
    const value = values[flow];
    const stray = value !== null && !usable.some((m) => m.id === value);
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-${flow}`}>{label}</Label>
        <Select
          id={`${id}-${flow}`}
          value={value ?? ""}
          disabled={disabled}
          className="w-72 max-w-full"
          onChange={(event) => onChange(flow, event.target.value || null)}
        >
          <option value="">Choose a model…</option>
          {stray ? (
            <option value={value}>
              {names[value] ?? value} (no longer offered)
            </option>
          ) : null}
          {usable.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </Select>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        {field("review", "Default model for Review")}
        {field("resolve", "Default model for Resolve")}
      </div>
      {suggestion ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={onSuggest}
          >
            Use {suggestion.name} for both
          </Button>
        </div>
      ) : null}
    </div>
  );
}
