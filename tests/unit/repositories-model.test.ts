import { describe, expect, it } from "vitest";
import {
  countOpenPrs,
  groupByOwner,
  planOwnerToggle,
  planRepoToggle,
  type KnownRepo,
} from "@/lib/settings/repositories";
import type { ScopeRule } from "@/lib/settings/scope";

const known: KnownRepo[] = [
  { owner: "Acme", name: "web", isPrivate: false, isArchived: false },
  { owner: "Acme", name: "api", isPrivate: true, isArchived: false },
  { owner: "octo", name: "tools", isPrivate: false, isArchived: true },
];
const all = { repoScope: "all_except_hidden" as const };
const only = { repoScope: "only_selected" as const };
const counts = countOpenPrs([
  { owner: "acme", repo: "WEB" },
  { owner: "Acme", repo: "web" },
  { owner: "octo", repo: "tools" },
]);

describe("groupByOwner", () => {
  it("groups, sorts, counts PRs and states each owner", () => {
    const groups = groupByOwner(
      known,
      [{ kind: "hidden", owner: "acme", name: "api" }],
      all,
      counts,
    );
    expect(groups.map((g) => g.owner)).toEqual(["Acme", "octo"]);
    expect(groups[0].repos.map((r) => r.name)).toEqual(["api", "web"]);
    expect(groups[0].state).toBe("some");
    expect(groups[0].openPrs).toBe(2);
    expect(groups[0].repos[1]).toMatchObject({ shown: true, openPrs: 2 });
    expect(groups[1].state).toBe("all");
  });

  it("is none for a hidden owner and all for a selected one", () => {
    expect(
      groupByOwner(
        known,
        [{ kind: "hidden", owner: "acme", name: "" }],
        all,
        counts,
      )[0].state,
    ).toBe("none");
    expect(
      groupByOwner(
        known,
        [{ kind: "selected", owner: "ACME", name: "" }],
        only,
        counts,
      )[0].state,
    ).toBe("all");
    expect(
      groupByOwner(known, [], only, counts).every((g) => g.state === "none"),
    ).toBe(true);
  });
});

describe("planRepoToggle", () => {
  const names = ["web", "api", "docs"];

  it("hides a repository with a hidden rule and shows it again by removing it", () => {
    expect(
      planRepoToggle("all_except_hidden", [], "Acme", "Web", false, names),
    ).toEqual({
      add: [{ kind: "hidden", owner: "acme", name: "web" }],
      remove: [],
    });
    const rules: ScopeRule[] = [{ kind: "hidden", owner: "acme", name: "web" }];
    expect(
      planRepoToggle("all_except_hidden", rules, "acme", "web", true, names),
    ).toEqual({
      add: [],
      remove: [{ kind: "hidden", owner: "acme", name: "web" }],
    });
  });

  it("splits a repository out of a hidden owner", () => {
    const rules: ScopeRule[] = [{ kind: "hidden", owner: "acme", name: "" }];
    const change = planRepoToggle(
      "all_except_hidden",
      rules,
      "acme",
      "web",
      true,
      names,
    );
    expect(change.remove).toEqual([
      { kind: "hidden", owner: "acme", name: "" },
    ]);
    expect(change.add).toEqual([
      { kind: "hidden", owner: "acme", name: "api" },
      { kind: "hidden", owner: "acme", name: "docs" },
    ]);
  });

  it("selects and deselects in only_selected, splitting a selected owner", () => {
    expect(
      planRepoToggle("only_selected", [], "acme", "web", true, names).add,
    ).toEqual([{ kind: "selected", owner: "acme", name: "web" }]);
    const owner: ScopeRule[] = [{ kind: "selected", owner: "acme", name: "" }];
    const change = planRepoToggle(
      "only_selected",
      owner,
      "acme",
      "web",
      false,
      names,
    );
    expect(change.remove).toEqual([
      { kind: "selected", owner: "acme", name: "" },
    ]);
    expect(change.add.map((r) => r.name)).toEqual(["api", "docs"]);
  });

  it("does nothing when the rule already says so", () => {
    const rules: ScopeRule[] = [{ kind: "hidden", owner: "acme", name: "" }];
    expect(
      planRepoToggle("all_except_hidden", rules, "acme", "web", false, names),
    ).toEqual({
      add: [],
      remove: [],
    });
  });
});

describe("planOwnerToggle", () => {
  it("replaces repository rules with one owner rule", () => {
    const rules: ScopeRule[] = [
      { kind: "hidden", owner: "acme", name: "web" },
      { kind: "hidden", owner: "other", name: "x" },
    ];
    expect(planOwnerToggle("all_except_hidden", rules, "Acme", false)).toEqual({
      add: [{ kind: "hidden", owner: "acme", name: "" }],
      remove: [{ kind: "hidden", owner: "acme", name: "web" }],
    });
  });

  it("clears every hidden rule of the owner when shown again", () => {
    const rules: ScopeRule[] = [
      { kind: "hidden", owner: "acme", name: "" },
      { kind: "hidden", owner: "acme", name: "web" },
    ];
    const change = planOwnerToggle("all_except_hidden", rules, "acme", true);
    expect(change.add).toEqual([]);
    expect(change.remove).toHaveLength(2);
  });

  it("selects an owner with one rule and deselects by removing its rules", () => {
    expect(planOwnerToggle("only_selected", [], "octo", true).add).toEqual([
      { kind: "selected", owner: "octo", name: "" },
    ]);
    const rules: ScopeRule[] = [
      { kind: "selected", owner: "octo", name: "tools" },
    ];
    const off = planOwnerToggle("only_selected", rules, "octo", false);
    expect(off.add).toEqual([]);
    expect(off.remove).toEqual([
      { kind: "selected", owner: "octo", name: "tools" },
    ]);
  });
});
