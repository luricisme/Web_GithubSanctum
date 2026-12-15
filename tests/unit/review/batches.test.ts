import { expect, it } from "vitest";
import { splitIntoBatches, type BatchFile } from "@/lib/review/batches";

const file = (path: string, size: number | null): BatchFile => ({
  path,
  previousPath: null,
  changeType: "modified",
  patch: size === null ? null : "x".repeat(size),
});

it("keeps PR order and fills a batch up to the budget", () => {
  const result = splitIntoBatches(
    [file("a", 40), file("b", 60), file("c", 10), file("d", 90)],
    100,
    40,
  );
  expect(result.batches.map((b) => b.map((e) => e.file.path))).toEqual([
    ["a", "b"],
    ["c", "d"],
  ]);
  expect(result.partialFiles).toBe(0);
});

it("puts a file larger than the budget alone and marks it truncated", () => {
  const result = splitIntoBatches(
    [file("a", 10), file("big", 500), file("b", 10)],
    100,
    40,
  );
  expect(result.batches.map((b) => b.map((e) => e.file.path))).toEqual([
    ["a"],
    ["big"],
    ["b"],
  ]);
  expect(result.batches[1][0].truncated).toBe(true);
  expect(result.partialFiles).toBe(1);
});

it("lists files without a text diff and leaves them out of the batches", () => {
  const result = splitIntoBatches([file("img", null), file("a", 10)], 100, 40);
  expect(result.noDiff).toEqual(["img"]);
  expect(result.batches).toHaveLength(1);
});

it("stops at the cap and names the files left out", () => {
  const files = Array.from({ length: 5 }, (_, i) => file(`f${i}`, 100));
  const result = splitIntoBatches(files, 100, 3);
  expect(result.batches).toHaveLength(3);
  expect(result.overflow).toEqual(["f3", "f4"]);
});

it("returns no batch for no file", () => {
  expect(splitIntoBatches([], 100, 40)).toEqual({
    batches: [],
    partialFiles: 0,
    overflow: [],
    noDiff: [],
  });
});
