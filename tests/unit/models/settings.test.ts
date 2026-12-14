import { describe, expect, it } from "vitest";
import {
  modelFor,
  modelLabel,
  modelStatus,
  selectableModels,
  validateChoices,
  type ModelSettingsView,
} from "@/lib/models/settings";

const model = (id: string, enabled = true) => ({
  id,
  name: id,
  description: null,
  usage: "1x",
  enabled,
  isDefault: false,
});

const view = (over: Partial<ModelSettingsView> = {}): ModelSettingsView => ({
  ticked: ["a", "b"],
  reviewDefault: "a",
  resolveDefault: "b",
  list: {
    models: [model("a"), model("b"), model("c"), model("off", false)],
    currentModelId: "a",
    skipped: 0,
  },
  listedAt: "2026-12-13T00:00:00.000Z",
  ...over,
});

describe("modelStatus", () => {
  it("is ok, no_longer_offered or not_enabled", () => {
    expect(modelStatus(view(), "a")).toBe("ok");
    expect(modelStatus(view(), "gone")).toBe("no_longer_offered");
    expect(modelStatus(view(), "off")).toBe("not_enabled");
  });
  it("flags nothing without a stored list", () => {
    expect(modelStatus(view({ list: null }), "anything")).toBe("ok");
  });
});

describe("selectableModels", () => {
  it("lists ticked, offered, enabled models in Copilot's order", () => {
    const v = view({ ticked: ["b", "a", "gone", "off"] });
    expect(selectableModels(v).map((m) => m.id)).toEqual(["a", "b"]);
  });
  it("is empty without a list", () => {
    expect(selectableModels(view({ list: null }))).toEqual([]);
  });
});

describe("modelFor", () => {
  it("uses a usable choice for this run", () => {
    expect(modelFor("review", view(), "b")).toEqual({ model: "b" });
  });
  it("refuses a choice that is not usable", () => {
    expect(modelFor("review", view(), "c")).toEqual({
      model: null,
      reason: "not_chosen",
    });
  });
  it("uses the default of the flow", () => {
    expect(modelFor("review", view())).toEqual({ model: "a" });
    expect(modelFor("resolve", view())).toEqual({ model: "b" });
  });
  it("has no default", () => {
    expect(modelFor("review", view({ reviewDefault: null }))).toEqual({
      model: null,
      reason: "no_default",
    });
  });
  it("does not use a default that is no longer offered", () => {
    const v = view({ reviewDefault: "gone", ticked: ["a", "b", "gone"] });
    expect(modelFor("review", v)).toEqual({
      model: null,
      reason: "default_not_offered",
    });
    expect(modelFor("resolve", v)).toEqual({ model: "b" });
  });
  it("never returns a CLI default", () => {
    const empty = view({
      ticked: [],
      reviewDefault: null,
      resolveDefault: null,
    });
    expect(modelFor("review", empty).model).toBeNull();
  });
});

describe("validateChoices", () => {
  const same = { ticked: ["a", "b"], reviewDefault: "a", resolveDefault: "b" };
  it("accepts the stored choices", () => {
    expect(validateChoices(view(), same)).toEqual({ ok: true });
  });
  it("accepts newly ticking an offered, enabled model", () => {
    expect(
      validateChoices(view(), { ...same, ticked: ["a", "b", "c"] }),
    ).toEqual({ ok: true });
  });
  it("refuses newly ticking a model that is not offered, not enabled or not a safe name", () => {
    for (const id of ["gone", "off", "--yolo"]) {
      expect(
        validateChoices(view(), { ...same, ticked: ["a", "b", id] }).ok,
      ).toBe(false);
    }
  });
  it("keeps an already ticked model that Copilot no longer offers", () => {
    const v = view({ ticked: ["a", "b", "gone"] });
    expect(validateChoices(v, { ...same, ticked: ["a", "b", "gone"] })).toEqual(
      { ok: true },
    );
  });
  it("refuses a default that is not ticked, including unticking a default", () => {
    expect(validateChoices(view(), { ...same, ticked: ["b"] }).ok).toBe(false);
    expect(validateChoices(view(), { ...same, reviewDefault: "c" }).ok).toBe(
      false,
    );
  });
  it("refuses a changed default that is not usable", () => {
    const v = view({ ticked: ["a", "b", "gone"] });
    expect(
      validateChoices(v, {
        ticked: ["a", "b", "gone"],
        reviewDefault: "gone",
        resolveDefault: "b",
      }).ok,
    ).toBe(false);
  });
  it("allows no default", () => {
    expect(
      validateChoices(view(), {
        ticked: [],
        reviewDefault: null,
        resolveDefault: null,
      }),
    ).toEqual({ ok: true });
  });
});

describe("modelLabel", () => {
  it("labels auto and custom-provider models, and nothing else", () => {
    expect(modelLabel({ id: "auto" })).toBe("auto");
    expect(modelLabel({ id: "ollama-http-127.0.0.1-11434/qwen3.5:9b" })).toBe(
      "custom provider",
    );
    expect(modelLabel({ id: "claude-sonnet-5.5" })).toBeNull();
  });
});
