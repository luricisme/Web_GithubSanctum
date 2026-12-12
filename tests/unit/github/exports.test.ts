import { expect, it } from "vitest";
import * as github from "@/server/github";

it("exposes the transport and the read-only operations, nothing else (contracts/github-operations.md)", () => {
  expect(Object.keys(github).sort()).toEqual([
    "GITHUB_API_BASE_URL",
    "GithubError",
    "createGithubClient",
    "fetchInboxPullRequests",
    "fetchPrDetail",
    "getConfiguredClient",
    "getViewer",
    "githubFetch",
    "hasGithubToken",
    "listAccessibleRepositories",
  ]);
});
