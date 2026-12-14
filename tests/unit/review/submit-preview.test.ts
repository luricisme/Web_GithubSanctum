import { expect, it } from "vitest";
import {
  blockedComments,
  postedBody,
  verdictOptions,
  verdictProblem,
} from "@/lib/review/submit-preview";
import type { DraftCommentView } from "@/lib/review/schema";

const comment = (over: Partial<DraftCommentView> = {}): DraftCommentView => ({
  id: 1,
  source: "ai",
  path: "a.ts",
  side: "RIGHT",
  line: 1,
  startLine: null,
  severity: null,
  rule: null,
  explanation: "",
  body: "text",
  suggestion: null,
  edited: false,
  state: "active",
  deleteReason: null,
  stale: false,
  notAnchored: false,
  githubFlag: null,
  similarThreadId: null,
  version: 1,
  ...over,
});

it("offers only Approve for an empty draft and all three otherwise", () => {
  expect(verdictOptions(0)).toEqual(["APPROVE"]);
  expect(verdictOptions(2)).toEqual(["COMMENT", "APPROVE", "REQUEST_CHANGES"]);
});

it("needs a summary or a comment to request changes, and refuses Comment with nothing", () => {
  expect(verdictProblem("REQUEST_CHANGES", "", 1)).toBeNull();
  expect(verdictProblem("REQUEST_CHANGES", "  ", 0)).toMatch(/only verdict/);
  expect(verdictProblem("COMMENT", "", 0)).toMatch(/only verdict/);
  expect(verdictProblem("APPROVE", "", 0)).toBeNull();
  expect(verdictProblem("COMMENT", "", 3)).toBeNull();
});

it("posts the text, then the suggestion as a suggestion block, and nothing else", () => {
  expect(postedBody(comment({ body: "Use a type." }))).toBe("Use a type.");
  expect(
    postedBody(
      comment({ body: "Use a type.", suggestion: "const a: number = 1;" }),
    ),
  ).toBe("Use a type.\n\n```suggestion\nconst a: number = 1;\n```");
});

it("uses a longer fence when the suggestion holds backticks", () => {
  const body = postedBody(comment({ suggestion: "x = `a`\n```\ny" }));
  expect(body).toContain("````suggestion");
  expect(body.endsWith("````")).toBe(true);
});

it("blocks empty, too long and not anchored comments, and ignores deleted ones", () => {
  const blocked = blockedComments([
    comment({ id: 1, body: " " }),
    comment({ id: 2, body: "x".repeat(60_000), suggestion: "y".repeat(100) }),
    comment({ id: 3, notAnchored: true }),
    comment({ id: 4, notAnchored: true, state: "deleted" }),
    comment({ id: 5 }),
  ]);
  expect(blocked).toEqual([
    { commentId: 1, reason: "empty" },
    { commentId: 2, reason: "too_long" },
    { commentId: 3, reason: "not_anchored" },
  ]);
});
