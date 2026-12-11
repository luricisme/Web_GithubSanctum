import { describe, expect, it } from "vitest";
import {
  isShown,
  scopeShowsNothing,
  visibleRows,
  type ScopeRule,
  type ScopedRow,
} from "@/lib/settings/scope";

const row = (
  owner: string,
  repo: string,
  list: ScopedRow["list"] = "mine",
  reviewReason: ScopedRow["reviewReason"] = null,
): ScopedRow => ({ owner, repo, list, reviewReason });

const rows = [
  row("Acme", "Web"),
  row("acme", "api"),
  row("octo", "demo", "review", "requested"),
  row("octo", "tools", "review", "reviewed_changed"),
];

const all = { repoScope: "all_except_hidden" as const, keepReviewed: true };
const only = { repoScope: "only_selected" as const, keepReviewed: true };

const names = (list: ScopedRow[]) => list.map((r) => `${r.owner}/${r.repo}`);

describe("visibleRows (data-model.md, Visible rows)", () => {
  it("shows everything when nothing is hidden", () => {
    expect(visibleRows(rows, all, [])).toHaveLength(4);
  });

  it("hides a repository or a whole owner, ignoring case", () => {
    const hideRepo: ScopeRule[] = [
      { kind: "hidden", owner: "ACME", name: "web" },
    ];
    expect(names(visibleRows(rows, all, hideRepo))).toEqual([
      "acme/api",
      "octo/demo",
      "octo/tools",
    ]);
    const hideOwner: ScopeRule[] = [
      { kind: "hidden", owner: "acme", name: "" },
    ];
    expect(names(visibleRows(rows, all, hideOwner))).toEqual([
      "octo/demo",
      "octo/tools",
    ]);
  });

  it("shows only selected repositories or owners in only_selected", () => {
    expect(visibleRows(rows, only, [])).toEqual([]);
    const rules: ScopeRule[] = [
      { kind: "selected", owner: "acme", name: "api" },
      { kind: "selected", owner: "octo", name: "" },
    ];
    expect(names(visibleRows(rows, only, rules))).toEqual([
      "acme/api",
      "octo/demo",
      "octo/tools",
    ]);
  });

  it("applies only the rule kind of the active mode", () => {
    const rules: ScopeRule[] = [
      { kind: "hidden", owner: "acme", name: "" },
      { kind: "selected", owner: "acme", name: "web" },
    ];
    expect(names(visibleRows(rows, all, rules))).not.toContain("Acme/Web");
    expect(names(visibleRows(rows, only, rules))).toEqual(["Acme/Web"]);
  });

  it("drops reviewed_changed rows when keep-reviewed is off", () => {
    const result = visibleRows(rows, { ...all, keepReviewed: false }, []);
    expect(names(result)).not.toContain("octo/tools");
    expect(names(result)).toContain("octo/demo");
  });
});

describe("isShown", () => {
  it("is false for a hidden owner in all_except_hidden", () => {
    expect(
      isShown(all, [{ kind: "hidden", owner: "acme", name: "" }], "acme", "x"),
    ).toBe(false);
  });
});

describe("scopeShowsNothing", () => {
  const known = [
    { owner: "acme", name: "web" },
    { owner: "acme", name: "api" },
  ];

  it("is true for only_selected with nothing selected", () => {
    expect(scopeShowsNothing(known, only, [])).toBe(true);
    expect(scopeShowsNothing([], only, [])).toBe(true);
  });

  it("is true when every known repository is hidden", () => {
    expect(
      scopeShowsNothing(known, all, [
        { kind: "hidden", owner: "acme", name: "" },
      ]),
    ).toBe(true);
  });

  it("is false when something remains, or nothing is known yet", () => {
    expect(
      scopeShowsNothing(known, all, [
        { kind: "hidden", owner: "acme", name: "web" },
      ]),
    ).toBe(false);
    expect(scopeShowsNothing([], all, [])).toBe(false);
    expect(
      scopeShowsNothing(known, only, [
        { kind: "selected", owner: "acme", name: "web" },
      ]),
    ).toBe(false);
  });
});
