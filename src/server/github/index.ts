// The single entry point for GitHub access. Server-only: imported by src/server, server actions
// and route handlers. Everything here is read-only except the two writes of feature 007, `createReview`
// and `deletePendingReview`, which only a confirmed Submit calls (contracts/github-review-operations.md),
// and the three writes of feature 009 (thread reply, resolve, PR comment), which only a confirmed reply step calls.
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
export { fetchPrFiles } from "./operations/files";
export {
  createReview,
  deletePendingReview,
  fetchPendingReview,
  fetchPrStates,
  fetchReviewContext,
  fetchReviewTarget,
  fetchReviewThreads,
  findSubmittedReview,
} from "./operations/review";
export type {
  CreateReviewInput,
  PendingComment,
  PendingReviewRead,
  ReviewComment,
  ReviewContext,
} from "./operations/review";
export type { ReviewTargetResult } from "./operations/review";
export {
  addPrComment,
  replyToThread,
  resolveThread,
} from "./operations/thread-writes";
export type { PrDetailResult } from "./operations/pr-detail";
export type { RawPrDetail } from "./map";
export type {
  InboxPullRequests,
  ReviewRecord,
} from "./operations/pull-requests";
export type { PullRequestRecord } from "./map";
export { GithubError } from "./errors";
export type { GithubErrorCode } from "./errors";
