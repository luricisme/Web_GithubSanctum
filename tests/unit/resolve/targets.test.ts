import { describe, expect, it } from "vitest";
import type { PrDetail } from "@/lib/pr/schema";
import { selectTargets } from "@/lib/resolve/targets";

const iso = "2026-12-01T10:00:00Z";
const url = "https://github.com/example-org/sample-repo/pull/7#x";
const thread = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  path: "src/cart.js",
  side: "right" as const,
  line: 4,
  startLine: null,
  originalLine: 3,
  isResolved: false,
  isOutdated: false,
  resolvedBy: null,
  diffHunk: "@@ -1 +1 @@",
  comments: [
    {
      id: `${id}c`,
      author: "reviewer-a",
      createdAt: iso,
      body: "Use reduce.",
      url,
    },
  ],
  commentsTotal: 1,
  ...over,
});
const detail = {
  threads: [
    thread("T1"),
    thread("T2", { isResolved: true }),
    thread("T3", { line: null, isOutdated: true }),
  ],
  timeline: [
    {
      kind: "comment",
      id: "C1",
      author: "reviewer-b",
      createdAt: iso,
      body: "Add a test.",
      bodyTruncated: false,
      url,
    },
    {
      kind: "comment",
      id: "C2",
      author: "reviewer-b",
      createdAt: iso,
      body: "Old note.",
      bodyTruncated: false,
      url,
    },
    {
      kind: "commit",
      id: "K1",
      oid: "a",
      headline: "h",
      author: "x",
      authoredAt: iso,
      url,
    },
    {
      kind: "review",
      id: "R1",
      author: "reviewer-c",
      submittedAt: iso,
      verdict: "commented",
      body: "",
      bodyTruncated: false,
      lineComments: 1,
      url,
    },
  ],
} as unknown as Pick<PrDetail, "threads" | "timeline">;

describe("selectTargets", () => {
  it("reads threads and general comments from the PR as it is now", () => {
    const { targets, skipped } = selectTargets(
      detail,
      ["thread:T1", "comment:C1", "thread:T3"],
      new Set(),
    );
    expect(skipped).toEqual([]);
    expect(targets.map((t) => t.ref)).toEqual([
      "thread:T1",
      "comment:C1",
      "thread:T3",
    ]);
    expect(targets[0]).toMatchObject({
      kind: "thread",
      path: "src/cart.js",
      line: 4,
      outdated: false,
      comments: [{ author: "reviewer-a", body: "Use reduce." }],
    });
    expect(targets[1]).toMatchObject({
      kind: "general",
      path: null,
      line: null,
    });
    // An outdated thread has no current line: the line it was written on is used.
    expect(targets[2]).toMatchObject({ outdated: true, line: 3 });
  });

  it("skips a resolved thread, a done comment, a missing one, an empty review and a bad ref, with the reason", () => {
    const { targets, skipped } = selectTargets(
      detail,
      [
        "thread:T2",
        "comment:C2",
        "thread:NOPE",
        "comment:R1",
        "comment:K1",
        "nonsense",
      ],
      new Set(["C2"]),
    );
    expect(targets).toEqual([]);
    expect(skipped).toEqual([
      { ref: "thread:T2", reason: "resolved" },
      { ref: "comment:C2", reason: "done" },
      { ref: "thread:NOPE", reason: "gone" },
      { ref: "comment:R1", reason: "gone" },
      { ref: "comment:K1", reason: "gone" },
      { ref: "nonsense", reason: "bad_ref" },
    ]);
  });

  it("takes findings from the map it is given and skips one it does not have", () => {
    const finding = {
      ref: "finding:5",
      kind: "finding" as const,
      path: "src/a.ts",
      line: 2,
      outdated: false,
      comments: [{ author: "self-review", body: "x" }],
    };
    const { targets, skipped } = selectTargets(
      detail,
      ["finding:5", "finding:6"],
      new Set(),
      new Map([["finding:5", finding]]),
    );
    expect(targets).toEqual([finding]);
    expect(skipped).toEqual([{ ref: "finding:6", reason: "gone" }]);
  });
});
