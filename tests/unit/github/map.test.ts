import { describe, expect, it } from "vitest";
import {
  asPullRequestNode,
  countUnresolved,
  mapCiState,
  mapPullRequest,
  mapReviewState,
  reviewedAndChanged,
  safeGithubUrl,
} from "@/server/github/map";
import type { PullRequestNode } from "@/server/github/schemas";

const node = (over: Record<string, unknown> = {}): PullRequestNode =>
  asPullRequestNode({
    __typename: "PullRequest",
    id: "PR_1",
    number: 7,
    title: "A title",
    url: "https://github.com/acme/web/pull/7",
    isDraft: false,
    updatedAt: "2026-12-10T01:00:00Z",
    repository: { nameWithOwner: "acme/web" },
    author: { login: "mia" },
    headRefName: "feature",
    baseRefName: "main",
    headRefOid: "aaa",
    reviewThreads: {
      totalCount: 0,
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [],
    },
    ...over,
  }) as PullRequestNode;

describe("mapCiState (research R5)", () => {
  it.each([
    ["SUCCESS", "passing"],
    ["FAILURE", "failing"],
    ["ERROR", "failing"],
    ["PENDING", "pending"],
    ["EXPECTED", "pending"],
    [null, "none"],
    [undefined, "none"],
    ["SOMETHING_NEW", "none"],
  ])("%s becomes %s", (input, expected) => {
    expect(mapCiState(input)).toBe(expected);
  });
});

describe("mapReviewState", () => {
  it("uses reviewDecision when it is set", () => {
    expect(mapReviewState("APPROVED", ["CHANGES_REQUESTED"])).toBe("approved");
    expect(mapReviewState("CHANGES_REQUESTED", [])).toBe("changes_requested");
    expect(mapReviewState("REVIEW_REQUIRED", ["APPROVED"])).toBe("pending");
  });
  it("derives it from the latest reviews when there is no decision", () => {
    expect(mapReviewState(null, ["APPROVED", "CHANGES_REQUESTED"])).toBe(
      "changes_requested",
    );
    expect(mapReviewState(null, ["APPROVED"])).toBe("approved");
    expect(mapReviewState(null, ["COMMENTED"])).toBe("pending");
    expect(mapReviewState(undefined, [])).toBe("pending");
  });
  it("falls back to pending for an unknown decision", () => {
    expect(mapReviewState("BRAND_NEW", [])).toBe("pending");
  });
});

describe("safeGithubUrl", () => {
  it("keeps github.com addresses only", () => {
    expect(safeGithubUrl("https://github.com/a/b/pull/1")).toBe(
      "https://github.com/a/b/pull/1",
    );
    for (const bad of [
      "javascript:alert(1)",
      "http://github.com/a/b",
      "https://evil.test/github.com/",
      "//github.com/a",
    ]) {
      expect(safeGithubUrl(bad)).toBeNull();
    }
  });
});

describe("reviewedAndChanged", () => {
  it("is true only when my review's commit is not the head", () => {
    expect(
      reviewedAndChanged(
        node({ viewerLatestReview: { commit: { oid: "old" } } }),
      ),
    ).toBe(true);
    expect(
      reviewedAndChanged(
        node({ viewerLatestReview: { commit: { oid: "aaa" } } }),
      ),
    ).toBe(false);
    expect(reviewedAndChanged(node({ viewerLatestReview: null }))).toBe(false);
  });
});

describe("mapPullRequest", () => {
  it("maps the fields the inbox shows", () => {
    const record = mapPullRequest(
      node({
        isDraft: true,
        reviewDecision: "APPROVED",
        commits: {
          nodes: [
            { commit: { oid: "x", statusCheckRollup: { state: "FAILURE" } } },
          ],
        },
        reviewThreads: {
          totalCount: 3,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{ isResolved: true }, { isResolved: false }, null],
        },
        totalCommentsCount: 4,
        reviews: { totalCount: 2 },
      }),
    );
    expect(record).toMatchObject({
      nodeId: "PR_1",
      owner: "acme",
      repo: "web",
      number: 7,
      authorLogin: "mia",
      isDraft: true,
      ciState: "failing",
      reviewState: "approved",
      unresolvedThreads: 1,
      commentsCount: 4,
      reviewsCount: 2,
    });
    expect(record?.updatedAt.toISOString()).toBe("2026-12-10T01:00:00.000Z");
  });

  it("adds follow-up unresolved threads and names a deleted author ghost", () => {
    const record = mapPullRequest(node({ author: null }), 20);
    expect(record?.authorLogin).toBe("ghost");
    expect(record?.unresolvedThreads).toBe(20);
  });

  it("skips a PR without a safe URL or a valid repository name", () => {
    expect(mapPullRequest(node({ url: "https://evil.test/x" }))).toBeNull();
    expect(
      mapPullRequest(node({ repository: { nameWithOwner: "nonsense" } })),
    ).toBeNull();
    expect(mapPullRequest(node({ updatedAt: "yesterday" }))).toBeNull();
  });
});

describe("asPullRequestNode and countUnresolved", () => {
  it("returns null for an issue, a null or junk", () => {
    expect(asPullRequestNode({ __typename: "Issue" })).toBeNull();
    expect(asPullRequestNode(null)).toBeNull();
    expect(asPullRequestNode("x")).toBeNull();
  });
  it("counts only unresolved threads", () => {
    expect(
      countUnresolved([{ isResolved: false }, { isResolved: true }, null]),
    ).toBe(1);
  });
});
