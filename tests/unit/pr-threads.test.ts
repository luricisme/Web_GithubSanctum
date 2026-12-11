import { describe, expect, it } from "vitest";
import type { ChangedFile, ReviewThread } from "@/lib/pr/schema";
import { anchorKey, placeThreads } from "@/lib/pr/threads";

const text = (path: string, patch: string): ChangedFile => ({
  path,
  previousPath: null,
  changeType: "modified",
  additions: 1,
  deletions: 1,
  sha: `sha-${path}`,
  diff: { kind: "text", patch },
});

// Old lines 1-3 and new lines 1-3: line 2 was replaced.
const PATCH = "@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three";

const thread = (
  id: string,
  over: Partial<ReviewThread> = {},
): ReviewThread => ({
  id,
  path: "a.ts",
  side: "right",
  line: 2,
  startLine: null,
  originalLine: 2,
  isResolved: false,
  isOutdated: false,
  resolvedBy: null,
  diffHunk: "@@ -1,3 +1,3 @@",
  comments: [],
  commentsTotal: 0,
  ...over,
});

const FILES = [text("a.ts", PATCH), text("b.ts", PATCH)];

const count = (placement: ReturnType<typeof placeThreads>) =>
  placement.orphans.length +
  Object.values(placement.files).reduce(
    (sum, file) =>
      sum +
      file.outdated.length +
      Object.values(file.anchors).reduce((n, list) => n + list.length, 0),
    0,
  );

describe("placeThreads", () => {
  it("attaches RIGHT threads to the new line number and LEFT to the old", () => {
    const placement = placeThreads(FILES, [
      thread("right", { side: "right", line: 2 }),
      thread("left", { side: "left", line: 2 }),
    ]);
    const anchors = placement.files["a.ts"].anchors;
    expect(anchors[anchorKey("right", 2)].map((t) => t.id)).toEqual(["right"]);
    expect(anchors[anchorKey("left", 2)].map((t) => t.id)).toEqual(["left"]);
  });

  it("puts a range under its last line", () => {
    const placement = placeThreads(FILES, [
      thread("range", { startLine: 1, line: 3 }),
    ]);
    expect(Object.keys(placement.files["a.ts"].anchors)).toEqual([
      anchorKey("right", 3),
    ]);
  });

  it("sends an outdated thread to the end of its file", () => {
    const placement = placeThreads(FILES, [
      thread("old", { isOutdated: true, line: null }),
      thread("old-with-line", { isOutdated: true, line: 2 }),
    ]);
    expect(placement.files["a.ts"].outdated.map((t) => t.id)).toEqual([
      "old",
      "old-with-line",
    ]);
    expect(placement.files["a.ts"].anchors).toEqual({});
  });

  it("sends a thread whose line the diff does not show to the end of its file", () => {
    const placement = placeThreads(FILES, [thread("far", { line: 500 })]);
    expect(placement.files["a.ts"].outdated.map((t) => t.id)).toEqual(["far"]);
  });

  it("sends a thread on a file with no text diff to the end of that file", () => {
    const binary: ChangedFile = {
      ...text("bin.dat", ""),
      diff: { kind: "none", reason: "binary_or_empty" },
    };
    const placement = placeThreads(
      [binary],
      [thread("t", { path: "bin.dat" })],
    );
    expect(placement.files["bin.dat"].outdated).toHaveLength(1);
  });

  it("lists a thread on a path that is not among the files as an orphan", () => {
    const placement = placeThreads(FILES, [
      thread("gone", { path: "removed.ts" }),
    ]);
    expect(placement.orphans.map((t) => t.id)).toEqual(["gone"]);
  });

  it("keeps the order of several threads on one line", () => {
    const placement = placeThreads(FILES, [
      thread("first"),
      thread("second"),
      thread("third"),
    ]);
    expect(
      placement.files["a.ts"].anchors[anchorKey("right", 2)].map((t) => t.id),
    ).toEqual(["first", "second", "third"]);
  });

  it("never drops a thread: the counts in equal the counts out", () => {
    const threads = [
      thread("1"),
      thread("2", { side: "left" }),
      thread("3", { isOutdated: true, line: null }),
      thread("4", { path: "b.ts", line: 9 }),
      thread("5", { path: "nope.ts" }),
      thread("6", { startLine: 1, line: 3, path: "b.ts" }),
    ];
    expect(count(placeThreads(FILES, threads))).toBe(threads.length);
    expect(count(placeThreads([], threads))).toBe(threads.length);
    expect(count(placeThreads(FILES, []))).toBe(0);
  });
});
