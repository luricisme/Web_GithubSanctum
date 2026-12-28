import { expect, it } from "vitest";
import {
  draftCommentSchema,
  draftSchema,
  submitPreviewSchema,
} from "@/lib/review/schema";
import { MAX_COMMENT } from "@/lib/review/limits";

const comment = {
  id: 1,
  source: "ai",
  path: "src/a.ts",
  side: "RIGHT",
  line: 4,
  startLine: null,
  severity: "major",
  rule: { title: "No any", setName: "TS" },
  explanation: "why",
  body: "Use a type.",
  suggestion: null,
  edited: false,
  state: "active",
  deleteReason: null,
  stale: false,
  notAnchored: false,
  githubFlag: null,
  similarThreadId: null,
  version: 1,
} as const;

const draft = {
  nodeId: "PR_1",
  mode: "review",
  state: "open",
  verdict: null,
  summary: "",
  submitState: "idle",
  submittedUrl: null,
  comments: [comment],
  version: 1,
} as const;

it("accepts a good draft", () => {
  expect(draftSchema.safeParse(draft).success).toBe(true);
});

it.each([
  ["a suggestion on the left side", { side: "LEFT", suggestion: "x" }],
  ["a reversed range", { startLine: 9 }],
  ["an empty body", { body: "   " }],
  ["a body over the limit", { body: "x".repeat(MAX_COMMENT + 1) }],
  ["an unsafe path", { path: "../secret" }],
  ["an absolute path", { path: "/etc/passwd" }],
  ["a token-shaped string", { body: "ghp_" + "a".repeat(30) }],
  ["an unknown severity", { severity: "critical" }],
])("refuses %s", (_name, patch) => {
  expect(draftCommentSchema.safeParse({ ...comment, ...patch }).success).toBe(
    false,
  );
});

it("refuses a submitted link outside github.com and a token in the summary", () => {
  expect(
    draftSchema.safeParse({ ...draft, submittedUrl: "https://evil.test/x" })
      .success,
  ).toBe(false);
  expect(
    draftSchema.safeParse({ ...draft, summary: "github_pat_" + "a".repeat(30) })
      .success,
  ).toBe(false);
});

it("checks the submit preview head is a full commit id", () => {
  const base = {
    comments: [],
    deletedCount: 0,
    verdictOptions: ["APPROVE"],
    defaultVerdict: "COMMENT",
    suggestedSummary: "",
    replacesPending: false,
    pendingDiffers: false,
    blocked: [],
    stale: false,
  };
  expect(
    submitPreviewSchema.safeParse({ ...base, headOid: "a".repeat(40) }).success,
  ).toBe(true);
  expect(
    submitPreviewSchema.safeParse({ ...base, headOid: "abc" }).success,
  ).toBe(false);
});
