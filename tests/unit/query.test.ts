import { describe, expect, it } from "vitest";
import { applyQuery, defaultQuery } from "@/lib/inbox/query";
import type { SamplePr } from "@/lib/inbox/schema";

let seq = 0;
function pr(overrides: Partial<SamplePr> = {}): SamplePr {
  seq += 1;
  return {
    id: `pr-${seq}`,
    tab: "mine",
    title: `Title ${seq}`,
    number: seq,
    repository: { owner: "acme", name: "web" },
    author: { login: "ada" },
    branch: { head: "feature", base: "main" },
    isDraft: false,
    ci: "passing",
    review: "pending",
    labels: [],
    unresolvedThreads: 0,
    changedFiles: 1,
    additions: 1,
    deletions: 1,
    updatedOffsetMinutes: seq,
    newActivity: { comments: 0, reviews: 0, commits: 0 },
    ...overrides,
  };
}

const ids = (prs: SamplePr[]) => prs.map((p) => p.id);

describe("applyQuery", () => {
  it("keeps the tabs separate", () => {
    const mine = pr({ id: "m" });
    const review = pr({ id: "r", tab: "review" });
    expect(ids(applyQuery([mine, review], defaultQuery).rows)).toEqual(["m"]);
    expect(
      ids(applyQuery([mine, review], { ...defaultQuery, tab: "review" }).rows),
    ).toEqual(["r"]);
  });

  it("filters by repository", () => {
    const a = pr({ id: "a", repository: { owner: "acme", name: "api" } });
    const b = pr({ id: "b", repository: { owner: "acme", name: "web" } });
    const { rows } = applyQuery([a, b], {
      ...defaultQuery,
      repository: "acme/api",
    });
    expect(ids(rows)).toEqual(["a"]);
  });

  it("searches the title and the number, case-insensitively, with or without #", () => {
    const a = pr({ id: "a", title: "Fix Login redirect", number: 42 });
    const b = pr({ id: "b", title: "Bump deps", number: 7 });
    const run = (search: string) =>
      ids(applyQuery([a, b], { ...defaultQuery, search }).rows);
    expect(run("login")).toEqual(["a"]);
    expect(run("LOGIN")).toEqual(["a"]);
    expect(run("42")).toEqual(["a"]);
    expect(run("#42")).toEqual(["a"]);
    expect(run("#7")).toEqual(["b"]);
    expect(run("  ")).toEqual(["a", "b"]);
  });

  it("sorts newest or oldest by last updated, stable on ties", () => {
    const old = pr({ id: "old", updatedOffsetMinutes: 500 });
    const tieA = pr({ id: "tieA", updatedOffsetMinutes: 10 });
    const tieB = pr({ id: "tieB", updatedOffsetMinutes: 10 });
    const input = [old, tieA, tieB];
    expect(ids(applyQuery(input, defaultQuery).rows)).toEqual([
      "tieA",
      "tieB",
      "old",
    ]);
    expect(
      ids(applyQuery(input, { ...defaultQuery, sortDirection: "oldest" }).rows),
    ).toEqual(["old", "tieA", "tieB"]);
  });

  it("hides drafts", () => {
    const draft = pr({ id: "d", isDraft: true, labels: ["draft"] });
    const open = pr({ id: "o" });
    expect(
      ids(
        applyQuery([draft, open], { ...defaultQuery, hideDrafts: true }).rows,
      ),
    ).toEqual(["o"]);
  });

  it("combines filters with AND", () => {
    const a = pr({ id: "a", title: "Login", isDraft: true, labels: ["draft"] });
    const b = pr({ id: "b", title: "Login" });
    const c = pr({ id: "c", title: "Other" });
    const { rows } = applyQuery([a, b, c], {
      ...defaultQuery,
      search: "login",
      hideDrafts: true,
    });
    expect(ids(rows)).toEqual(["b"]);
  });

  it("reports no-match only when a non-default query removes every row", () => {
    const a = pr({ id: "a", title: "Login" });
    expect(applyQuery([a], { ...defaultQuery, search: "zzz" })).toEqual({
      rows: [],
      isNoMatch: true,
    });
    expect(
      applyQuery([a], { ...defaultQuery, search: "login" }).isNoMatch,
    ).toBe(false);
    expect(applyQuery([], defaultQuery)).toEqual({
      rows: [],
      isNoMatch: false,
    });
    expect(
      applyQuery([a], {
        ...defaultQuery,
        sortDirection: "oldest",
        tab: "review",
      }).isNoMatch,
    ).toBe(false);
  });
});
