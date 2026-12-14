import { expect, it } from "vitest";
import { isStale, liveFactsFrom } from "@/lib/review/staleness";

const files = [
  {
    path: "src/a.ts",
    previousPath: null,
    changeType: "modified" as const,
    patch: "@@ -1,3 +1,3 @@\n a\n-b\n+B\n c",
  },
];

it("is stale when the comment was made against another head", () => {
  expect(isStale("a".repeat(40), "a".repeat(40))).toBe(false);
  expect(isStale("a".repeat(40), "b".repeat(40))).toBe(true);
});

it("says whether a place is in the current diff: changed, context, and gone", () => {
  const facts = liveFactsFrom("h".repeat(40), files);
  const at = (
    line: number,
    side: "LEFT" | "RIGHT" = "RIGHT",
    startLine: number | null = null,
  ) => facts.isAnchored({ path: "src/a.ts", side, line, startLine });
  expect(at(2)).toBe(true);
  expect(at(1)).toBe(true);
  expect(at(2, "LEFT")).toBe(true);
  expect(at(40)).toBe(false);
  expect(at(3, "RIGHT", 1)).toBe(true);
  expect(
    facts.isAnchored({
      path: "other.ts",
      side: "RIGHT",
      line: 1,
      startLine: null,
    }),
  ).toBe(false);
  expect(facts.headOid).toBe("h".repeat(40));
});
