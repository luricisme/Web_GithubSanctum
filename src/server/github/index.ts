// The single entry point for GitHub access. Server-only: imported by src/server, server actions
// and route handlers. Everything here is read-only (contracts/github-operations.md).
export { GITHUB_API_BASE_URL, githubFetch } from "./transport";
export {
  createGithubClient,
  getConfiguredClient,
  hasGithubToken,
} from "./client";
export type { GithubClient } from "./client";
export { getViewer } from "./operations/viewer";
export type { Viewer } from "./operations/viewer";
export { listAccessibleRepositories } from "./operations/repositories";
export type { AccessibleRepository } from "./operations/repositories";
export { fetchInboxPullRequests } from "./operations/pull-requests";
export { fetchPrDetail } from "./operations/pr-detail";
export type { PrDetailResult } from "./operations/pr-detail";
export type { RawPrDetail } from "./map";
export type {
  InboxPullRequests,
  ReviewRecord,
} from "./operations/pull-requests";
export type { PullRequestRecord } from "./map";
export { GithubError } from "./errors";
export type { GithubErrorCode } from "./errors";
