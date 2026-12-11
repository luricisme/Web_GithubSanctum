import { describe, expect, it } from "vitest";
import {
  prDetailSchema,
  prPageResultSchema,
  threadState,
  timelineEntrySchema,
} from "@/lib/pr/schema";

const base = {
  nodeId: "PR_1",
  owner: "lumen-works",
  repo: "billing-api",
  number: 482,
  title: "Add proration",
  url: "https://github.com/lumen-works/billing-api/pull/482",
  state: "open" as const,
  isDraft: false,
  isFork: false,
  author: "alex-rivera",
  base: "main",
  head: "feature/x",
  headOid: "abc1234567",
  ci: "passing" as const,
  review: "pending" as const,
  body: "",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-10T00:00:00Z",
  viewerLogin: "alex-rivera",
  timeline: [],
  timelineTruncated: false,
  files: [],
  filesTruncated: false,
  totals: { files: 0, additions: 0, deletions: 0 },
  threads: [],
  threadsTruncated: false,
  loadedAt: "2026-12-11T00:00:00Z",
};

describe("prDetailSchema", () => {
  it("accepts a minimal detail and defaults the truncation flags of bodies", () => {
    const parsed = prDetailSchema.parse(base);
    expect(parsed.bodyTruncated).toBe(false);
  });

  it("turns any address that is not on github.com into null", () => {
    const parsed = prDetailSchema.parse({
      ...base,
      url: "https://evil.example/pull/1",
      timeline: [
        {
          kind: "comment",
          id: "c1",
          author: "a",
          createdAt: "2026-12-02T00:00:00Z",
          body: "x",
          url: "javascript:alert(1)",
        },
      ],
    });
    expect(parsed.url).toBeNull();
    expect(parsed.timeline[0]).toMatchObject({ kind: "comment", url: null });
  });

  it("refuses a token-shaped string anywhere (data-model P4)", () => {
    const token = `ghp_${"a".repeat(30)}`;
    expect(() =>
      prDetailSchema.parse({ ...base, body: `see ${token}` }),
    ).toThrow();
    expect(() =>
      prDetailSchema.parse({ ...base, title: `github_pat_${"B".repeat(30)}` }),
    ).toThrow();
  });

  it("refuses a PR that is not open, and a missing viewer", () => {
    expect(() => prDetailSchema.parse({ ...base, state: "merged" })).toThrow();
    expect(() => prDetailSchema.parse({ ...base, viewerLogin: "" })).toThrow();
  });
});

describe("timelineEntrySchema", () => {
  it("discriminates comment, review and commit entries", () => {
    expect(
      timelineEntrySchema.parse({
        kind: "review",
        id: "r1",
        author: "a",
        submittedAt: "2026-12-02T00:00:00Z",
        verdict: "changes_requested",
        body: "",
        lineComments: 3,
        url: null,
      }),
    ).toMatchObject({ kind: "review", verdict: "changes_requested" });
    expect(() =>
      timelineEntrySchema.parse({ kind: "review", id: "r1", verdict: "nope" }),
    ).toThrow();
  });
});

describe("threadState", () => {
  it("ranks outdated over resolved over unresolved", () => {
    expect(threadState({ isOutdated: true, isResolved: true })).toBe(
      "outdated",
    );
    expect(threadState({ isOutdated: true, isResolved: false })).toBe(
      "outdated",
    );
    expect(threadState({ isOutdated: false, isResolved: true })).toBe(
      "resolved",
    );
    expect(threadState({ isOutdated: false, isResolved: false })).toBe(
      "unresolved",
    );
  });
});

describe("prPageResultSchema", () => {
  it("accepts every result kind", () => {
    expect(
      prPageResultSchema.parse({
        result: "not_tracked",
        state: "merged",
        url: "https://github.com/o/r/pull/1",
      }).result,
    ).toBe("not_tracked");
    expect(
      prPageResultSchema.parse({
        result: "error",
        code: "pr_not_found",
        retryAt: null,
      }).result,
    ).toBe("error");
    expect(prPageResultSchema.parse({ result: "invalid_address" }).result).toBe(
      "invalid_address",
    );
    expect(() =>
      prPageResultSchema.parse({ result: "error", code: "made_up" }),
    ).toThrow();
  });
});
