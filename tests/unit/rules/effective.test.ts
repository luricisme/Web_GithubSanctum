import { describe, expect, it } from "vitest";
import { effectiveRules } from "@/lib/rules/effective";
import type { RuleSetView, RuleView } from "@/lib/rules/schema";

let id = 1;
const rule = (
  title: string,
  severity: RuleView["severity"] = "major",
  fileScope: string[] = [],
): RuleView => ({
  id: id++,
  title,
  severity,
  rationale: "",
  fileScope,
  goodExample: null,
  badExample: null,
  version: 1,
});
const set = (
  over: Partial<RuleSetView> & { id: number; name: string },
): RuleSetView => ({
  enabled: true,
  scope: "all",
  repos: [],
  rules: [],
  version: 1,
  ...over,
});

const all = set({ id: 1, name: "All", rules: [rule("A1")] });
const onlyA = set({
  id: 2,
  name: "Only A",
  scope: "selected",
  repos: ["acme/a"],
  rules: [rule("A2")],
});
const off = set({ id: 3, name: "Off", enabled: false, rules: [rule("A3")] });
const sets = [all, onlyA, off];

describe("effectiveRules", () => {
  it("uses enabled sets for all repositories and for the selected one", () => {
    const result = effectiveRules(sets, "acme/a");
    expect(result.used.map((u) => u.set.name)).toEqual(["All", "Only A"]);
    expect(result.used[1].rules.map((r) => r.title)).toEqual(["A2"]);
    expect(result.leftOut).toEqual([
      { set: { id: 3, name: "Off" }, reason: "off" },
    ]);
  });

  it("leaves out a selected set for another repository, and a switched off set", () => {
    const result = effectiveRules(sets, "acme/b");
    expect(result.used.map((u) => u.set.name)).toEqual(["All"]);
    expect(result.leftOut.map((l) => [l.set.name, l.reason])).toEqual([
      ["Only A", "other_repositories"],
      ["Off", "off"],
    ]);
  });

  it("compares the repository ignoring letter case, and handles an unknown repository", () => {
    expect(effectiveRules(sets, "ACME/A").used).toHaveLength(2);
    expect(
      effectiveRules(sets, "nobody/nothing").used.map((u) => u.set.name),
    ).toEqual(["All"]);
  });

  it("uses nothing when no set applies", () => {
    const result = effectiveRules([off, onlyA], "acme/b");
    expect(result.used).toEqual([]);
    expect(result.conflicts).toEqual([]);
  });

  it("flags conflicts only among the rules that are used", () => {
    const dup = set({ id: 4, name: "Dup", rules: [rule("A1", "nit")] });
    const hidden = set({
      id: 5,
      name: "Hidden",
      enabled: false,
      rules: [rule("A1", "blocker")],
    });
    const result = effectiveRules([all, dup, hidden], "x/y");
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({ kind: "severity_conflict" });
    expect(result.conflicts[0].a.setName).toBe("All");
    expect(result.conflicts[0].b.setName).toBe("Dup");
  });
});
