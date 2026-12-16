import { expect, it } from "vitest";
import { issuesForBatch } from "@/lib/issues/batch";

const issue = (
  key: string,
  over: Partial<Parameters<typeof issuesForBatch>[0][number]> = {},
) => ({
  key,
  origin: "found" as const,
  linkedFrom: null,
  sourceFiles: [] as string[],
  openDefect: false,
  ...over,
});

it("lists issues tied to a file of the batch plus those tied to none", () => {
  const issues = [
    issue("AAA-1", { sourceFiles: ["a.tc"] }),
    issue("BBB-2", { sourceFiles: ["b.tc"] }),
    issue("CCC-3"),
  ];
  expect(issuesForBatch(issues, ["a.tc"]).map((i) => i.key)).toEqual([
    "AAA-1",
    "CCC-3",
  ]);
  expect(issuesForBatch(issues, ["z.tc"]).map((i) => i.key)).toEqual(["CCC-3"]);
});

it("a linked issue follows the files of its parent, even in another batch", () => {
  const issues = [
    issue("AAA-1", { sourceFiles: ["a.tc"] }),
    issue("DDD-4", {
      origin: "linked",
      linkedFrom: { key: "AAA-1" } as never,
    }),
  ];
  expect(issuesForBatch(issues, ["a.tc"]).map((i) => i.key)).toEqual([
    "AAA-1",
    "DDD-4",
  ]);
  expect(issuesForBatch(issues, ["b.tc"]).map((i) => i.key)).toEqual([]);
});

it("orders open defects first, then found, then linked, each by key", () => {
  const issues = [
    issue("ZZZ-1", { origin: "linked" }),
    issue("BBB-2"),
    issue("AAA-1"),
    issue("YYY-9", { origin: "linked", openDefect: true }),
  ];
  expect(issuesForBatch(issues, []).map((i) => i.key)).toEqual([
    "YYY-9",
    "AAA-1",
    "BBB-2",
    "ZZZ-1",
  ]);
});
