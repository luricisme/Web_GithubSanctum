import { describe, expect, it } from "vitest";
import {
  activityHref,
  parseFilters,
  ruleStats,
  toRow,
  type StoredEntry,
} from "@/lib/activity/view";

const entry = (over: Partial<StoredEntry> = {}): StoredEntry => ({
  id: 1,
  at: new Date("2026-12-27T10:00:00Z"),
  kind: "commit_pushed",
  owner: "acme",
  repo: "web",
  number: 7,
  what: "Pushed one commit to fix",
  whereText: "acme/web#7",
  source: "proposals 1",
  detail: {},
  result: "ok",
  ...over,
});

describe("filters", () => {
  it("treats unknown values as not set and round-trips the rest", () => {
    expect(
      parseFilters({ repo: "x", type: "toString", page: "-2" }),
    ).toStrictEqual({ repo: null, type: null, page: 1 });
    const filters = parseFilters({
      repo: "Acme/Web",
      type: "replies",
      page: "3",
    });
    expect(activityHref(filters)).toBe(
      "/activity?repo=acme%2Fweb&type=replies&page=3",
    );
  });
});

describe("a row", () => {
  it("links the pushed commit and never shows other stored details", () => {
    const oid = "a".repeat(40);
    const row = toRow(
      entry({ detail: { commitOid: oid, path: "C:\\secret" } }),
    );
    expect(row.github).toBe(`https://github.com/acme/web/commit/${oid}`);
    expect(JSON.stringify(row)).not.toContain("secret");
  });

  it("says why a failed write failed and links the PR, not the unpushed commit", () => {
    const row = toRow(
      entry({
        result: "failed",
        detail: { commitOid: "a".repeat(40), reason: "push_branch_moved" },
      }),
    );
    expect(row).toMatchObject({
      failed: true,
      reason: "push branch moved",
      github: "https://github.com/acme/web/pull/7",
    });
  });
});

describe("rule stats", () => {
  const rule = { ruleSetName: "Set", ruleTitle: "Names" };
  const row = (
    id: number,
    commentId: number,
    outcome: string,
    reason: string | null = null,
  ) => ({ ...rule, id, commentId, outcome, reason });

  it("counts each finding once and adds up", () => {
    const [names, gone, unused] = ruleStats(
      [
        { set: "Set", title: "Names" },
        { set: "Set", title: "Unused" },
      ],
      [
        row(1, 1, "posted"),
        row(2, 2, "deleted", "wrong"),
        row(3, 3, "deleted"),
        row(4, 4, "fixed"),
        row(5, 4, "left_unposted"), // the self draft discarded after the fix went out
        row(6, 5, "replaced"),
        { ...row(7, 7, "posted"), ruleTitle: "Old" },
        { ...row(8, 8, "posted"), ruleTitle: null },
      ],
      [
        { ...rule, id: 1 },
        { ...rule, id: 6 },
      ],
    );
    expect(names).toMatchObject({
      produced: 6,
      posted: 1,
      fixed: 1,
      deleted: 2,
      reasons: { wrong: 1, none: 1 },
      notSent: 2,
      current: true,
    });
    expect(gone).toMatchObject({ title: "Old", current: false, produced: 1 });
    expect(unused).toMatchObject({ title: "Unused", produced: 0 });
  });
});
