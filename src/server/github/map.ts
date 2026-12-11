import type { CiState, ReviewState } from "@/lib/inbox/schema";
import { NEW_CAP, type Activity } from "@/lib/pr/new-items";
import type {
  ChangedFile,
  PrDetail,
  ReviewThread,
  TimelineEntry,
} from "@/lib/pr/schema";
import { stripControl } from "@/lib/pr/text";
import {
  pullRequestNodeSchema,
  threadNodeSchema,
  timelineNodeSchema,
  type PrDetailNode,
  type PullRequestNode,
  type RestFileItem,
} from "./schemas";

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
  // Times of comments, reviews and commits by others (research R1); absent means none stored.
  activity?: Activity;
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

const sameLogin = (login: string | null | undefined, viewer: string) =>
  viewer !== "" && (login ?? "").toLowerCase() === viewer.toLowerCase();

/** The newest NEW_CAP times, ascending; a time that is not a date is dropped. */
function newest(times: (string | null | undefined)[]): string[] {
  return times
    .filter((time): time is string => typeof time === "string")
    .map((time) => new Date(time))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => a.getTime() - b.getTime())
    .slice(-NEW_CAP)
    .map((date) => date.toISOString());
}

/**
 * The times of comments, submitted reviews and commits that were not made by the viewer
 * (contracts/github-operations.md, "InboxSearch change"). A comment with no author (a deleted
 * account) and a commit whose e-mail GitHub cannot link to an account count as somebody else's; a
 * review that is pending or has no submission time is skipped.
 */
export function mapActivity(
  node: PullRequestNode,
  viewerLogin: string,
): Activity {
  const comments = (node.comments?.nodes ?? []).flatMap((comment) =>
    comment && !sameLogin(comment.author?.login, viewerLogin)
      ? [comment.createdAt]
      : [],
  );
  const reviews = (node.reviews?.nodes ?? []).flatMap((review) =>
    review &&
    review.state !== "PENDING" &&
    review.submittedAt &&
    !sameLogin(review.author?.login, viewerLogin)
      ? [review.submittedAt]
      : [],
  );
  const commits = (node.commits?.nodes ?? []).flatMap((entry) => {
    const commit = entry?.commit;
    if (!commit?.committedDate) return [];
    const mine =
      sameLogin(commit.author?.user?.login, viewerLogin) ||
      sameLogin(commit.committer?.user?.login, viewerLogin);
    return mine ? [] : [commit.committedDate];
  });
  return {
    comments: newest(comments),
    reviews: newest(reviews),
    commits: newest(commits),
  };
}

/** One PR record, or null when the node cannot be shown (no safe URL, bad repository name). */
export function mapPullRequest(
  node: PullRequestNode,
  extraUnresolved = 0,
  viewerLogin = "",
): PullRequestRecord | null {
  const url = safeGithubUrl(node.url);
  const [owner, repo, ...rest] = node.repository.nameWithOwner.split("/");
  if (!url || !owner || !repo || rest.length > 0) return null;
  const updatedAt = new Date(node.updatedAt);
  if (Number.isNaN(updatedAt.getTime())) return null;

  const lastCommit = (node.lastCommit ?? node.commits)?.nodes.at(-1)?.commit;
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
    activity: mapActivity(node, viewerLogin),
  };
}

/** Narrows an unknown search node to a pull request, or null (an issue, or a hidden node). */
export function asPullRequestNode(value: unknown): PullRequestNode | null {
  const parsed = pullRequestNodeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------------------------
// PR detail (feature 004, contracts/github-operations.md "Mapping rules"). Like the mappers above
// they never throw on an unknown value: an item that cannot be shown is skipped.

export const MAX_BODY = 65_536;

/** Text from GitHub with control characters removed, cut at MAX_BODY characters. */
export function cleanText(text: string | null | undefined): {
  text: string;
  truncated: boolean;
} {
  const clean = stripControl(text ?? "");
  if (clean.length <= MAX_BODY) return { text: clean, truncated: false };
  let cut = clean.slice(0, MAX_BODY);
  // Never end on half of a surrogate pair.
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return { text: cut, truncated: true };
}

/** An ISO time (UTC) from any date string GitHub sends, or null when it is not a date. */
function toIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** An unknown state is treated as closed: it is never shown as a live PR. */
export function mapDetailState(state: string): "open" | "merged" | "closed" {
  if (state === "OPEN") return "open";
  if (state === "MERGED") return "merged";
  return "closed";
}

/** The verdict word of a review; a pending review (only mine can be visible) is dropped. */
export function mapReviewVerdict(
  state: string,
): "approved" | "changes_requested" | "commented" | "dismissed" | null {
  switch (state) {
    case "APPROVED":
      return "approved";
    case "CHANGES_REQUESTED":
      return "changes_requested";
    case "DISMISSED":
      return "dismissed";
    case "PENDING":
      return null;
    default:
      return "commented";
  }
}

export function mapFileChange(
  status: string,
): "added" | "modified" | "deleted" | "renamed" {
  switch (status) {
    case "added":
    case "copied":
      return "added";
    case "removed":
      return "deleted";
    case "renamed":
      return "renamed";
    default:
      return "modified";
  }
}

/**
 * One changed file. GitHub omits `patch` for binary files, for empty files and for text files too
 * large to show; only the last has changed lines, which is how it is told apart.
 */
export function mapRestFile(file: RestFileItem): ChangedFile {
  const changeType = mapFileChange(file.status);
  const base = {
    path: stripControl(file.filename),
    previousPath: file.previous_filename
      ? stripControl(file.previous_filename)
      : null,
    changeType,
    additions: file.additions,
    deletions: file.deletions,
    sha: file.sha,
  };
  if (file.patch) {
    return { ...base, diff: { kind: "text", patch: stripControl(file.patch) } };
  }
  const changed = file.additions + file.deletions;
  if (changed > 0) {
    return { ...base, diff: { kind: "none", reason: "too_large" } };
  }
  return {
    ...base,
    diff: {
      kind: "none",
      reason: changeType === "renamed" ? "renamed_only" : "binary_or_empty",
    },
  };
}

const login = (user: { login: string } | null | undefined) =>
  user?.login ? stripControl(user.login) : "ghost";

/** One timeline node, or null (an unknown type, a pending review, a bad date). */
export function mapTimelineNode(value: unknown): TimelineEntry | null {
  const parsed = timelineNodeSchema.safeParse(value);
  if (!parsed.success) return null;
  const node = parsed.data;

  if (node.__typename === "IssueComment") {
    const createdAt = toIso(node.createdAt);
    if (!createdAt) return null;
    const body = cleanText(node.body);
    return {
      kind: "comment",
      id: node.id,
      author: login(node.author),
      createdAt,
      body: body.text,
      bodyTruncated: body.truncated,
      url: node.url ? safeGithubUrl(node.url) : null,
    };
  }

  if (node.__typename === "PullRequestReview") {
    const verdict = mapReviewVerdict(node.state);
    const submittedAt = toIso(node.submittedAt);
    if (!verdict || !submittedAt) return null;
    const body = cleanText(node.body);
    return {
      kind: "review",
      id: node.id,
      author: login(node.author),
      submittedAt,
      verdict,
      body: body.text,
      bodyTruncated: body.truncated,
      lineComments: node.comments?.totalCount ?? 0,
      url: node.url ? safeGithubUrl(node.url) : null,
    };
  }

  const authoredAt = toIso(node.commit.authoredDate);
  if (!authoredAt) return null;
  const user = node.commit.author?.user;
  const name = node.commit.author?.name;
  return {
    kind: "commit",
    id: node.id,
    oid: node.commit.oid,
    headline: stripControl(node.commit.messageHeadline ?? ""),
    author: user?.login
      ? stripControl(user.login)
      : name
        ? stripControl(name)
        : "ghost",
    authoredAt,
    url: node.url ? safeGithubUrl(node.url) : null,
  };
}

/** One review thread, or null (no path, no comments, bad data). */
export function mapThreadNode(value: unknown): ReviewThread | null {
  const parsed = threadNodeSchema.safeParse(value);
  if (!parsed.success || !parsed.data.path) return null;
  const node = parsed.data;
  const comments = node.comments.nodes.flatMap((comment) => {
    if (!comment) return [];
    const createdAt = toIso(comment.createdAt);
    if (!createdAt) return [];
    return [
      {
        id: comment.id,
        author: login(comment.author),
        createdAt,
        body: cleanText(comment.body).text,
        url: comment.url ? safeGithubUrl(comment.url) : null,
      },
    ];
  });
  if (comments.length === 0) return null;
  const firstHunk = node.comments.nodes.find((c) => c?.diffHunk)?.diffHunk;
  const positive = (n: number | null | undefined) =>
    typeof n === "number" && n >= 1 ? n : null;
  return {
    id: node.id,
    path: stripControl(node.path),
    side: node.diffSide === "LEFT" ? "left" : "right",
    line: positive(node.line),
    startLine: positive(node.startLine),
    originalLine: positive(node.originalLine),
    isResolved: node.isResolved,
    isOutdated: node.isOutdated,
    resolvedBy: node.resolvedBy?.login
      ? stripControl(node.resolvedBy.login)
      : null,
    diffHunk: stripControl(firstHunk ?? ""),
    comments,
    commentsTotal: Math.max(node.comments.totalCount, comments.length),
  };
}

export type RawPrDetail = Omit<PrDetail, "loadedAt">;

const timeOf = (entry: TimelineEntry): number =>
  Date.parse(
    entry.kind === "review"
      ? entry.submittedAt
      : entry.kind === "commit"
        ? entry.authoredAt
        : entry.createdAt,
  );

/** Assembles the detail of an open PR from the pages the operation read. */
export function mapPrDetail(input: {
  node: PrDetailNode;
  ref: { owner: string; repo: string };
  viewerLogin: string;
  timelineNodes: unknown[];
  threadNodes: unknown[];
  files: RestFileItem[];
  truncated: { timeline: boolean; threads: boolean; files: boolean };
}): RawPrDetail | null {
  const { node, ref, files } = input;
  const url = safeGithubUrl(node.url);
  const createdAt = toIso(node.createdAt);
  const updatedAt = toIso(node.updatedAt);
  if (!url || !createdAt || !updatedAt) return null;

  const body = cleanText(node.body);
  const lastCommit = node.commits?.nodes.at(-1)?.commit;
  const timeline = input.timelineNodes
    .map(mapTimelineNode)
    .filter((entry): entry is TimelineEntry => entry !== null)
    .sort((a, b) => timeOf(a) - timeOf(b));
  const threads = input.threadNodes
    .map(mapThreadNode)
    .filter((thread): thread is ReviewThread => thread !== null);
  const mappedFiles = files.map(mapRestFile);
  const summed = {
    additions: mappedFiles.reduce((sum, file) => sum + file.additions, 0),
    deletions: mappedFiles.reduce((sum, file) => sum + file.deletions, 0),
  };

  return {
    nodeId: node.id,
    owner: ref.owner,
    repo: ref.repo,
    number: node.number,
    title: stripControl(node.title),
    url,
    state: "open",
    isDraft: node.isDraft,
    isFork: node.isCrossRepository,
    author: login(node.author),
    base: stripControl(node.baseRefName),
    head: stripControl(node.headRefName),
    headOid: node.headRefOid,
    ci: mapCiState(lastCommit?.statusCheckRollup?.state),
    review: mapReviewState(node.reviewDecision, []),
    body: body.text,
    bodyTruncated: body.truncated,
    createdAt,
    updatedAt,
    viewerLogin: input.viewerLogin,
    timeline,
    timelineTruncated: input.truncated.timeline,
    files: mappedFiles,
    filesTruncated: input.truncated.files,
    totals: input.truncated.files
      ? {
          files: Math.max(node.changedFiles, mappedFiles.length),
          additions: Math.max(node.additions, summed.additions),
          deletions: Math.max(node.deletions, summed.deletions),
        }
      : { files: mappedFiles.length, ...summed },
    threads,
    threadsTruncated: input.truncated.threads,
  };
}
