"use client";

import { AlertTriangleIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import type { ModelInfo } from "@/lib/ai/types";
import { modelLabel, type ModelStatus } from "@/lib/models/settings";

const STATUS_TEXT: Record<Exclude<ModelStatus, "ok">, string> = {
  no_longer_offered: "No longer offered by Copilot",
  not_enabled: "Not enabled for your account",
};

// One model: a tick, its name and description, the cost class Copilot reports, a label for `auto`
// and custom-provider models, and a flag in words with an icon when it cannot be used.
export function ModelRow({
  model,
  ticked,
  status,
  disabled,
  onToggle,
}: {
  model: Pick<ModelInfo, "id" | "name" | "description" | "usage">;
  ticked: boolean;
  status: ModelStatus;
  disabled: boolean;
  onToggle: (next: boolean) => void;
}) {
  const label = modelLabel(model);
  const blocked = status === "not_enabled";
  return (
    <li
      data-model={model.id}
      className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 bw-b-hair py-3"
    >
      <Checkbox
        checked={ticked}
        disabled={disabled || (blocked && !ticked)}
        aria-label={`Show ${model.name} in the run panel`}
        onCheckedChange={(next) => onToggle(next === true)}
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold">{model.name}</span>
          <span className="font-mono text-xs text-muted">{model.id}</span>
          {model.usage ? <Badge variant="outline">{model.usage}</Badge> : null}
          {label ? <Badge variant="secondary">{label}</Badge> : null}
        </p>
        {model.description ? (
          <p className="m-0 text-sm text-ink-2">{model.description}</p>
        ) : null}
        {status !== "ok" ? (
          <p className="m-0 flex w-fit items-center gap-2 rounded-control bg-ci-pending-bg px-2 py-1 text-sm text-ci-pending">
            <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
            {STATUS_TEXT[status]}
          </p>
        ) : null}
      </div>
    </li>
  );
}
