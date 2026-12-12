import { describe, expect, it } from "vitest";
import {
  MAX_BODY,
  cleanText,
  mapDetailState,
  mapFileChange,
  mapRestFile,
  mapReviewVerdict,
  mapThreadNode,
  mapTimelineNode,
} from "@/server/github/map";

// The pure mappers of the PR detail (contracts/github-operations.md, "Mapping rules"). They never
// throw on an unknown value.

describe("cleanText", () => {
  it("strips control characters, keeps newline and tab, and passes null as empty", () => {
    expect(cleanText("a\u0007b\nc\td")).toEqual({
      text: "ab\nc\td",
      truncated: false,
    });
    expect(cleanText(null)).toEqual({ text: "", truncated: false });
    expect(cleanText(undefined)).toEqual({ text: "", truncated: false });
  });

  it("cuts at 65,536 characters and says so", () => {
    const long = "x".repeat(MAX_BODY + 10);
    const result = cleanText(long);
    expect(result.text).toHaveLength(MAX_BODY);
    expect(result.truncated).toBe(true);
    expect(cleanText("x".repeat(MAX_BODY)).truncated).toBe(false);
  });

  it("does not leave half of a surrogate pair at the cut", () => {
    const text = `${"x".repeat(MAX_BODY - 1)}😀`;
    const result = cleanText(text);
    expect(result.truncated).toBe(true);
    expect(result.text.endsWith("\uD83D")).toBe(false);
    expect(result.text.length).toBeLessThanOrEqual(MAX_BODY);
  });
});

describe("mapDetailState", () => {
  it("maps the three states and treats anything unknown as closed", () => {
    expect(mapDetailState("OPEN")).toBe("open");
    expect(mapDetailState("MERGED")).toBe("merged");
    expect(mapDetailState("CLOSED")).toBe("closed");
    expect(mapDetailState("SOMETHING_NEW")).toBe("closed");
    expect(mapDetailState("")).toBe("closed");
  });
});

describe("mapReviewVerdict", () => {
  it("maps each review state, drops a pending one and calls an unknown one commented", () => {
    expect(mapReviewVerdict("APPROVED")).toBe("approved");
    expect(mapReviewVerdict("CHANGES_REQUESTED")).toBe("changes_requested");
    expect(mapReviewVerdict("COMMENTED")).toBe("commented");
    expect(mapReviewVerdict("DISMISSED")).toBe("dismissed");
    expect(mapReviewVerdict("PENDING")).toBeNull();
    expect(mapReviewVerdict("WHATEVER")).toBe("commented");
  });
});

describe("mapFileChange", () => {
  it("maps GitHub's file statuses", () => {
    expect(mapFileChange("added")).toBe("added");
    expect(mapFileChange("removed")).toBe("deleted");
    expect(mapFileChange("modified")).toBe("modified");
    expect(mapFileChange("renamed")).toBe("renamed");
    expect(mapFileChange("copied")).toBe("added");
    expect(mapFileChange("changed")).toBe("modified");
    expect(mapFileChange("unknown")).toBe("modified");
  });
});

describe("mapRestFile", () => {
  const base = {
    filename: "a.ts",
    status: "modified",
    additions: 1,
    deletions: 0,
    changes: 1,
    sha: "abc",
  };
  it("keeps the patch of a text file", () => {
    expect(mapRestFile({ ...base, patch: "@@ -1 +1 @@\n+x" })).toMatchObject({
      path: "a.ts",
      diff: { kind: "text", patch: "@@ -1 +1 @@\n+x" },
    });
  });
  it("explains a file with no patch", () => {
    const none = (over: object) => mapRestFile({ ...base, ...over }).diff;
    expect(none({ additions: 0, changes: 0 })).toEqual({
      kind: "none",
      reason: "binary_or_empty",
    });
    expect(
      none({
        status: "renamed",
        previous_filename: "b.ts",
        additions: 0,
        changes: 0,
      }),
    ).toEqual({ kind: "none", reason: "renamed_only" });
    expect(none({ additions: 10, deletions: 5, changes: 15 })).toEqual({
      kind: "none",
      reason: "too_large",
    });
  });
  it("strips control characters from a path", () => {
    expect(mapRestFile({ ...base, filename: "a\u0007b.ts" }).path).toBe(
      "ab.ts",
    );
  });
});

describe("mapTimelineNode", () => {
  it("maps a comment, with a ghost author and a safe URL", () => {
    const entry = mapTimelineNode({
      __typename: "IssueComment",
      id: "c1",
      body: "hi",
      createdAt: "2026-12-01T00:00:00Z",
      url: "https://evil.example/x",
      author: null,
    });
    expect(entry).toMatchObject({
      kind: "comment",
      author: "ghost",
      body: "hi",
      url: null,
    });
  });

  it("maps a review and drops a pending one", () => {
    const review = (state: string) => ({
      __typename: "PullRequestReview",
      id: "r1",
      state,
      body: null,
      submittedAt: "2026-12-01T00:00:00Z",
      url: "https://github.com/o/r/pull/1#r1",
      author: { login: "a" },
      comments: { totalCount: 3 },
    });
    expect(mapTimelineNode(review("APPROVED"))).toMatchObject({
      kind: "review",
      verdict: "approved",
      body: "",
      lineComments: 3,
    });
    expect(mapTimelineNode(review("PENDING"))).toBeNull();
  });

  it("shows the commit author's name when GitHub has no user for it", () => {
    const commit = (user: object | null) => ({
      __typename: "PullRequestCommit",
      id: "k1",
      url: "https://github.com/o/r/commit/abc",
      commit: {
        oid: "abcdef0123",
        messageHeadline: "Fix",
        authoredDate: "2026-12-01T00:00:00Z",
        author: { name: "Jo Doe", user },
        committer: { user: null },
      },
    });
    expect(mapTimelineNode(commit({ login: "jo" }))).toMatchObject({
      kind: "commit",
      author: "jo",
    });
    expect(mapTimelineNode(commit(null))).toMatchObject({ author: "Jo Doe" });
  });

  it("skips an unknown type, a null and junk", () => {
    expect(mapTimelineNode({ __typename: "ClosedEvent" })).toBeNull();
    expect(mapTimelineNode(null)).toBeNull();
    expect(mapTimelineNode("x")).toBeNull();
  });

  it("marks a body cut at the limit", () => {
    const entry = mapTimelineNode({
      __typename: "IssueComment",
      id: "c1",
      body: "x".repeat(MAX_BODY + 1),
      createdAt: "2026-12-01T00:00:00Z",
      url: null,
      author: { login: "a" },
    });
    expect(entry).toMatchObject({ kind: "comment", bodyTruncated: true });
  });
});

describe("mapThreadNode", () => {
  const raw = (over: Record<string, unknown> = {}) => ({
    id: "t1",
    isResolved: false,
    isOutdated: false,
    path: "a.ts",
    line: 3,
    startLine: null,
    originalLine: 3,
    originalStartLine: null,
    diffSide: "RIGHT",
    startDiffSide: null,
    resolvedBy: null,
    comments: {
      totalCount: 1,
      nodes: [
        {
          id: "c1",
          body: "text",
          createdAt: "2026-12-01T00:00:00Z",
          url: "https://github.com/o/r/pull/1#c1",
          diffHunk: "@@ -1 +1 @@\n+x",
          author: { login: "a" },
        },
      ],
    },
    ...over,
  });

  it("maps a thread, its side and its first diff hunk", () => {
    expect(mapThreadNode(raw())).toMatchObject({
      id: "t1",
      path: "a.ts",
      side: "right",
      line: 3,
      isResolved: false,
      diffHunk: "@@ -1 +1 @@\n+x",
      commentsTotal: 1,
    });
    expect(mapThreadNode(raw({ diffSide: "LEFT" }))).toMatchObject({
      side: "left",
    });
    expect(mapThreadNode(raw({ diffSide: "SOMETHING" }))).toMatchObject({
      side: "right",
    });
  });

  it("keeps null lines of an outdated thread and the resolver", () => {
    expect(
      mapThreadNode(
        raw({
          line: null,
          isOutdated: true,
          resolvedBy: { login: "b" },
          isResolved: true,
        }),
      ),
    ).toMatchObject({ line: null, isOutdated: true, resolvedBy: "b" });
  });

  it("drops a thread with no path or no comments, and null", () => {
    expect(mapThreadNode(raw({ path: "" }))).toBeNull();
    expect(
      mapThreadNode(raw({ comments: { totalCount: 0, nodes: [] } })),
    ).toBeNull();
    expect(mapThreadNode(null)).toBeNull();
  });

  it("reports more comments than the ones read", () => {
    const thread = mapThreadNode(
      raw({ comments: { ...raw().comments, totalCount: 60 } }),
    );
    expect(thread?.commentsTotal).toBe(60);
    expect(thread?.comments).toHaveLength(1);
  });
});
