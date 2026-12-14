import { expect, it } from "vitest";
import {
  anchorsFromFiles,
  partitionReviewAnchors,
  sinceKey,
} from "@/lib/ai/anchor";
import type { ReviewOutput } from "@/lib/ai/output-schema";

const anchors = anchorsFromFiles([
  {
    path: "src/a.ts",
    previousPath: null,
    changeType: "modified",
    patch: "@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three",
  },
  {
    path: "gone.ts",
    previousPath: null,
    changeType: "deleted",
    patch: "@@ -1 +0,0 @@\n-x",
  },
]);

const f = (over: Record<string, unknown> = {}) => ({
  path: "src/a.ts",
  line: 2,
  side: "RIGHT" as const,
  severity: "minor" as const,
  rule: null,
  explanation: "why",
  comment: "do this",
  ...over,
});
const out = (findings: unknown[]): ReviewOutput =>
  ({ findings }) as unknown as ReviewOutput;

it("keeps a finding on a changed line and normalises its path", () => {
  const { kept, dropped } = partitionReviewAnchors(
    out([f({ path: ".\\src\\a.ts" })]),
    anchors,
  );
  expect(kept.map((x) => x.path)).toEqual(["src/a.ts"]);
  expect(dropped).toEqual([]);
});

it.each([
  ["../x", "path_unsafe"],
  ["/etc/passwd", "path_unsafe"],
  ["other.ts", "path_not_in_pr"],
])("drops path %s as %s", (path, reason) => {
  const { kept, dropped } = partitionReviewAnchors(out([f({ path })]), anchors);
  expect(kept).toEqual([]);
  expect(dropped[0].reason).toBe(reason);
});

it("drops a line that is not in the diff, and checks the old side against the old path", () => {
  expect(
    partitionReviewAnchors(out([f({ line: 50 })]), anchors).dropped[0].reason,
  ).toBe("line_not_in_diff");
  expect(
    partitionReviewAnchors(
      out([f({ path: "gone.ts", side: "LEFT", line: 1 })]),
      anchors,
    ).kept,
  ).toHaveLength(1);
  expect(
    partitionReviewAnchors(
      out([f({ path: "gone.ts", side: "RIGHT", line: 1 })]),
      anchors,
    ).dropped[0].reason,
  ).toBe("path_not_in_pr");
});

it("applies the checks in order: unsafe path before not in PR before line", () => {
  const { dropped } = partitionReviewAnchors(
    out([
      f({ path: "../a", line: 999 }),
      f({ path: "z.ts", line: 999 }),
      f({ line: 999 }),
    ]),
    anchors,
  );
  expect(dropped.map((d) => d.reason)).toEqual([
    "path_unsafe",
    "path_not_in_pr",
    "line_not_in_diff",
  ]);
});

it("in a since-last-review run keeps only RIGHT lines changed since", () => {
  const sinceRight = new Set([sinceKey("src/a.ts", 2)]);
  const { kept, dropped } = partitionReviewAnchors(
    out([f({ line: 2 }), f({ line: 3 }), f({ side: "LEFT", line: 2 })]),
    anchors,
    { sinceRight },
  );
  expect(kept.map((x) => x.line)).toEqual([2]);
  expect(dropped.map((d) => d.reason)).toEqual(["since_range", "since_range"]);
});

it("never echoes the model's text or an unsafe path in a dropped entry", () => {
  const { dropped } = partitionReviewAnchors(
    out([
      f({
        path: "../../secret ghp_abcdefghijklmnopqrstuvwxyz",
        comment: "SECRET",
      }),
    ]),
    anchors,
  );
  expect(JSON.stringify(dropped)).not.toMatch(/secret|SECRET|ghp_/);
  expect(dropped[0].path).toBe("(unsafe path)");
});
