import type { CiState, ReviewState } from "@/lib/inbox/schema";
import { pullRequestNodeSchema, type PullRequestNode } from "./schemas";

// Pure mappers from GraphQL values to the app's own values (research R5). They never throw on an
// unknown value: an unknown CI state is `none`, an unknown review decision is `pending`.

export type PullRequestRecord = {
  nodeId: string;
  owner: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  authorLogin: string;
  headRef: string;
  baseRef: string;
  isDraft: boolean;
  ciState: CiState;
  reviewState: ReviewState;
  unresolvedThreads: number;
  changedFiles: number;
  additions: number;
  deletions: number;
  commentsCount: number;
  reviewsCount: number;
  updatedAt: Date;
};

export function mapCiState(state: string | null | undefined): CiState {
  switch (state) {
    case "SUCCESS":
      return "passing";
    case "FAILURE":
    case "ERROR":
      return "failing";
    case "PENDING":
    case "EXPECTED":
      return "pending";
    default:
      return "none";
  }
}

/** `reviewDecision` when set; otherwise derived from each reviewer's latest opinionated review. */
export function mapReviewState(
  decision: string | null | undefined,
  latestStates: string[],
): ReviewState {
  if (decision === "APPROVED") return "approved";
  if (decision === "CHANGES_REQUESTED") return "changes_requested";
  if (decision === "REVIEW_REQUIRED") return "pending";
  if (latestStates.includes("CHANGES_REQUESTED")) return "changes_requested";
  if (latestStates.includes("APPROVED")) return "approved";
  return "pending";
}

const GITHUB_PREFIX = "https://github.com/";

/** The URL only if it is a github.com address; anything else is not rendered as a link. */
export function safeGithubUrl(url: string): string | null {
  return url.startsWith(GITHUB_PREFIX) ? url : null;
}

export function countUnresolved(
  nodes: ({ isResolved: boolean } | null)[],
): number {
  return nodes.filter((node) => node && !node.isResolved).length;
}

/** True when the viewer reviewed this PR and its head commit has moved since. */
export function reviewedAndChanged(node: PullRequestNode): boolean {
  const reviewedOid = node.viewerLatestReview?.commit?.oid;
  return Boolean(reviewedOid) && reviewedOid !== node.headRefOid;
}

/** One PR record, or null when the node cannot be shown (no safe URL, bad repository name). */
export function mapPullRequest(
  node: PullRequestNode,
  extraUnresolved = 0,
): PullRequestRecord | null {
  const url = safeGithubUrl(node.url);
  const [owner, repo, ...rest] = node.repository.nameWithOwner.split("/");
  if (!url || !owner || !repo || rest.length > 0) return null;
  const updatedAt = new Date(node.updatedAt);
  if (Number.isNaN(updatedAt.getTime())) return null;

  const lastCommit = node.commits?.nodes.at(-1)?.commit;
  const latestStates = (node.latestOpinionatedReviews?.nodes ?? [])
    .map((review) => review?.state)
    .filter((state): state is string => typeof state === "string");

  return {
    nodeId: node.id,
    owner,
    repo,
    number: node.number,
    title: node.title,
    url,
    authorLogin: node.author?.login ?? "ghost",
    headRef: node.headRefName,
    baseRef: node.baseRefName,
    isDraft: node.isDraft,
    ciState: mapCiState(lastCommit?.statusCheckRollup?.state),
    reviewState: mapReviewState(node.reviewDecision, latestStates),
    unresolvedThreads:
      countUnresolved(node.reviewThreads.nodes) + extraUnresolved,
    changedFiles: node.changedFiles,
    additions: node.additions,
    deletions: node.deletions,
    commentsCount: node.totalCommentsCount ?? 0,
    reviewsCount: node.reviews?.totalCount ?? 0,
    updatedAt,
  };
}

/** Narrows an unknown search node to a pull request, or null (an issue, or a hidden node). */
export function asPullRequestNode(value: unknown): PullRequestNode | null {
  const parsed = pullRequestNodeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
