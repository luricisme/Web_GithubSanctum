import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { effectiveRules } from "@/lib/rules/effective";
import type { RuleSetView } from "@/lib/rules/schema";
import { modelFor, selectableModels } from "@/lib/models/settings";

// The surface features 007 and 008 read (specs/006-setup-rules-models/contracts/run-panel-handoff.md):
// pure functions under src/lib that import nothing from src/server.

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

describe("run panel hand-off", () => {
  it("is importable without a server import", () => {
    for (const file of [
      ...filesUnder("src/lib/rules"),
      ...filesUnder("src/lib/models"),
    ]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@\/server\//);
    }
  });

  it("pre-ticks the sets effectiveRules uses", () => {
    const sets: RuleSetView[] = [
      {
        id: 1,
        name: "A",
        enabled: true,
        scope: "all",
        repos: [],
        rules: [],
        version: 1,
      },
      {
        id: 2,
        name: "B",
        enabled: true,
        scope: "selected",
        repos: ["x/y"],
        rules: [],
        version: 1,
      },
    ];
    expect(effectiveRules(sets, "x/y").used.map((u) => u.set.id)).toEqual([
      1, 2,
    ]);
    expect(effectiveRules(sets, "x/z").used.map((u) => u.set.id)).toEqual([1]);
  });

  it("never gives a run a model it was not told to use", () => {
    const view = {
      ticked: [],
      reviewDefault: null,
      resolveDefault: null,
      list: null,
      listedAt: null,
    };
    expect(selectableModels(view)).toEqual([]);
    expect(modelFor("review", view)).toEqual({
      model: null,
      reason: "no_default",
    });
  });
});
