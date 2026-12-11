/**
 * Builders for the `InboxSearch` answer of the fixture GitHub, with the activity lists of feature 004
 * (contracts/github-operations.md, "InboxSearch change"). They have no dependency on Node's module
 * system, so the end-to-end tests (loaded as CommonJS by Playwright) can import them through
 * seed-from-sample.ts. Everything is fictional.
 */

type Json = Record<string, unknown>;
type Login = string | null;

export const ME = "alex-rivera";

export const oid = (n: number, tag = "c") =>
  `${tag}${n.toString(16).padStart(39, "0")}`;

const who = (login: Login) => (login === null ? null : { login });
// The activity part of an `InboxSearch` node (feature 004, contracts/github-operations.md,
// "InboxSearch change"): three connections of times and logins, as GitHub answers them.

export type ActivityInput = {
  comments?: { at: string; by: Login }[];
  // `at` is null for a pending review (it has no submission time).
  reviews?: { at: string | null; by: Login; state?: string }[];
  commits?: { at: string; author: Login; committer?: Login }[];
};

/** `lastCommit`, `commits`, `comments` and `reviews` for a search node. */
export function activityFields(
  activity: ActivityInput = {},
  options: { oid?: string; rollup?: string | null; reviewTotal?: number } = {},
): Json {
  const user = (login: Login) => (login === null ? null : { user: { login } });
  const reviews = activity.reviews ?? [];
  return {
    lastCommit: {
      nodes: [
        {
          commit: {
            oid: options.oid ?? oid(1),
            statusCheckRollup: options.rollup
              ? { state: options.rollup }
              : null,
          },
        },
      ],
    },
    commits: {
      nodes: (activity.commits ?? []).map((commit) => ({
        commit: {
          committedDate: commit.at,
          author: user(commit.author),
          committer: user(commit.committer ?? commit.author),
        },
      })),
    },
    comments: {
      nodes: (activity.comments ?? []).map((comment) => ({
        createdAt: comment.at,
        author: who(comment.by),
      })),
    },
    reviews: {
      totalCount: options.reviewTotal ?? reviews.length,
      nodes: reviews.map((review) => ({
        state: review.state ?? (review.at === null ? "PENDING" : "COMMENTED"),
        submittedAt: review.at,
        author: who(review.by),
      })),
    },
  };
}

/** One `PullRequest` node of the `InboxSearch` answer, with the activity of feature 004. */
export function searchNode(input: {
  id: string;
  number: number;
  owner: string;
  repo: string;
  title?: string;
  author?: Login;
  activity?: ActivityInput;
  rollup?: string | null;
}): Json {
  return {
    __typename: "PullRequest",
    id: input.id,
    number: input.number,
    title: input.title ?? `Pull request ${input.number}`,
    url: `https://github.com/${input.owner}/${input.repo}/pull/${input.number}`,
    isDraft: false,
    updatedAt: "2026-12-10T07:30:00Z",
    repository: { nameWithOwner: `${input.owner}/${input.repo}` },
    author: who(input.author === undefined ? ME : input.author),
    headRefName: `feature/${input.number}`,
    baseRefName: "main",
    headRefOid: oid(input.number),
    changedFiles: 1,
    additions: 1,
    deletions: 1,
    reviewDecision: null,
    latestOpinionatedReviews: { nodes: [] },
    viewerLatestReview: null,
    reviewThreads: {
      totalCount: 0,
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [],
    },
    totalCommentsCount: 0,
    ...activityFields(input.activity, {
      oid: oid(input.number),
      rollup: input.rollup,
    }),
  };
}
