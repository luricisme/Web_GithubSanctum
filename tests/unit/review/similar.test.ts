import { expect, it } from "vitest";
import type { ReviewThread } from "@/lib/pr/schema";
import { findSimilarThread } from "@/lib/review/similar";

const thread = (patch: Partial<ReviewThread>): ReviewThread => ({
  id: "T1",
  path: "a.ts",
  side: "right",
  line: 10,
  startLine: null,
  originalLine: 10,
  isResolved: false,
  isOutdated: false,
  resolvedBy: null,
  diffHunk: "",
  comments: [],
  commentsTotal: 0,
  ...patch,
});

const finding = { path: "a.ts", side: "RIGHT" as const, line: 10 };

it("finds an open thread on the same line and side", () => {
  expect(findSimilarThread(finding, [thread({})])).toBe("T1");
});

it("overlaps ranges on either side", () => {
  expect(
    findSimilarThread({ ...finding, line: 12, startLine: 9 }, [thread({})]),
  ).toBe("T1");
  expect(findSimilarThread(finding, [thread({ line: 12, startLine: 8 })])).toBe(
    "T1",
  );
  expect(findSimilarThread({ ...finding, line: 8 }, [thread({})])).toBeNull();
});

it("ignores another file, the other side, resolved and outdated threads", () => {
  expect(findSimilarThread(finding, [thread({ path: "b.ts" })])).toBeNull();
  expect(findSimilarThread(finding, [thread({ side: "left" })])).toBeNull();
  expect(findSimilarThread(finding, [thread({ isResolved: true })])).toBeNull();
  expect(findSimilarThread(finding, [thread({ isOutdated: true })])).toBeNull();
  expect(findSimilarThread(finding, [thread({ line: null })])).toBeNull();
});
