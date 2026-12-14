import { expect, it } from "vitest";
import * as github from "@/server/github";

it("exposes the transport and the read-only operations, nothing else (contracts/github-operations.md)", () => {
  expect(Object.keys(github).sort()).toEqual([
    "GITHUB_API_BASE_URL",
    "GithubError",
    "createGithubClient",
    "createReview",
    "deletePendingReview",
    "fetchInboxPullRequests",
    "fetchPendingReview",
    "fetchPrDetail",
    "fetchPrFiles",
    "fetchPrStates",
    "fetchReviewContext",
    "fetchReviewTarget",
    "fetchReviewThreads",
    "findSubmittedReview",
    "getConfiguredClient",
    "getViewer",
    "githubFetch",
    "hasGithubToken",
    "listAccessibleRepositories",
  ]);
});
