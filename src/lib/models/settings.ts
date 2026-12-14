import { MODEL_NAME } from "@/lib/ai/models";
import type { ModelInfo } from "@/lib/ai/types";

// Which models the run panel may offer, and which one a run uses (specs/006-setup-rules-models,
// contracts/run-panel-handoff.md). Pure: no database, no process. The list is the last good read
// from Copilot CLI, so nothing here starts Copilot.

export type StoredList = {
  models: ModelInfo[];
  currentModelId: string | null;
  skipped: number;
};

export type ModelSettingsView = {
  ticked: string[];
  reviewDefault: string | null;
  resolveDefault: string | null;
  list: StoredList | null;
  listedAt: string | null;
};

export type Flow = "review" | "resolve";

/** `no_longer_offered`: absent from the last good list. `not_enabled`: listed, but not enabled for this account. */
export type ModelStatus = "ok" | "no_longer_offered" | "not_enabled";

/** With no stored list nothing can be known, so nothing is flagged. */
export function modelStatus(view: ModelSettingsView, id: string): ModelStatus {
  if (view.list === null) return "ok";
  const found = view.list.models.find((model) => model.id === id);
  if (!found) return "no_longer_offered";
  return found.enabled ? "ok" : "not_enabled";
}

/** Ticked, still offered and enabled, in Copilot's order. */
export function selectableModels(view: ModelSettingsView): ModelInfo[] {
  if (view.list === null) return [];
  const ticked = new Set(view.ticked);
  return view.list.models.filter((m) => ticked.has(m.id) && m.enabled);
}

export type ModelChoice =
  | { model: string }
  | {
      model: null;
      reason: "no_default" | "default_not_offered" | "not_chosen";
    };

/**
 * The model of a run: the user's choice for this run when it can be used, else the flow's default
 * when it can be used, else `null` with the reason so the panel asks. There is never a "CLI default".
 */
export function modelFor(
  flow: Flow,
  view: ModelSettingsView,
  chosen?: string | null,
): ModelChoice {
  const usable = new Set(selectableModels(view).map((model) => model.id));
  if (chosen) {
    return usable.has(chosen)
      ? { model: chosen }
      : { model: null, reason: "not_chosen" };
  }
  const fallback = flow === "review" ? view.reviewDefault : view.resolveDefault;
  if (fallback === null) return { model: null, reason: "no_default" };
  return usable.has(fallback)
    ? { model: fallback }
    : { model: null, reason: "default_not_offered" };
}

export type Choices = {
  ticked: string[];
  reviewDefault: string | null;
  resolveDefault: string | null;
};

/**
 * Checks a save against what is stored. A model newly ticked must be offered and enabled; one that
 * was already ticked may stay ticked even when Copilot no longer offers it (it is flagged, not lost).
 * A default must be ticked, and a default that changes must be usable. A default cannot be unticked.
 */
export function validateChoices(
  view: ModelSettingsView,
  next: Choices,
): { ok: true } | { ok: false; message: string } {
  const before = new Set(view.ticked);
  // Offered by Copilot and enabled for this account, whether or not it is ticked yet.
  const usable = new Set(
    (view.list?.models ?? []).filter((m) => m.enabled).map((m) => m.id),
  );
  const ticked = new Set(next.ticked);
  for (const id of ticked) {
    if (!MODEL_NAME.test(id))
      return { ok: false, message: "A model name is not valid." };
    if (!before.has(id) && !usable.has(id))
      return {
        ok: false,
        message: `${id} is not offered by Copilot or is not enabled for your account.`,
      };
  }
  for (const [label, value, saved] of [
    ["Review", next.reviewDefault, view.reviewDefault],
    ["Resolve", next.resolveDefault, view.resolveDefault],
  ] as const) {
    if (value === null) continue;
    if (!ticked.has(value))
      return {
        ok: false,
        message: `The ${label} default must be one of the ticked models. Choose another default first.`,
      };
    if (value !== saved && !usable.has(value))
      return {
        ok: false,
        message: `The ${label} default must be a model Copilot offers and your account can use.`,
      };
  }
  return { ok: true };
}

/** `auto` and custom-provider models are shown labelled; when a model cannot be told, no label. */
export function modelLabel(
  model: Pick<ModelInfo, "id">,
): "auto" | "custom provider" | null {
  if (model.id === "auto") return "auto";
  return /[/:]/.test(model.id) ? "custom provider" : null;
}
