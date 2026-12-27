import { expect, it } from "vitest";
import * as github from "@/server/github";

it("exposes the transport, the read-only operations and the writes of features 007 and 009, nothing else (contracts/github-operations.md)", () => {
  expect(Object.keys(github).sort()).toEqual([
    "GITHUB_API_BASE_URL",
    "GithubError",
    "addPrComment",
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
    "replyToThread",
    "resolveThread",
  ]);
});
