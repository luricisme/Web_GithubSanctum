import { SAMPLE_PRS } from "@/lib/inbox/sample-data";
import type { SamplePr } from "@/lib/inbox/schema";
import { activityFields, ME, type ActivityInput } from "./search-nodes";
import type { Fixture } from "./fixtures";

// Builds the recorded-style GitHub answers for the fixture stack from the 002 sample set, so the
// real fetch pipeline stores the same pull requests the mock inbox showed, every CI state, review
// decision, draft, size and label included (specs/003-github-connection-inbox/contracts/ci-checks.md).
// All names and people are fictional.

export const SAMPLE_LOGIN = "alex-rivera";
export const MARKUP_TITLE =
  '<img src=x onerror=alert(1)> & "quotes" <script>x</script>';

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const PAGE = 10;
const oid = (n: number, tag = "a") =>
  `${tag}${n.toString(16).padStart(39, "0")}`;

function fixture(
  request: Fixture["request"],
  body: unknown,
  headers: Record<string, string> = {},
  note = "Built from the sample set for the fixture stack.",
  variant?: Fixture["variant"],
): Fixture {
  return {
    request,
    ...(variant ? { variant } : {}),
    response: { status: 200, headers: { ...JSON_HEADERS, ...headers }, body },
    recordedAt: "2026-12-10",
    note,
  };
}

const REVIEW_DECISION: Record<SamplePr["review"], string> = {
  approved: "APPROVED",
  changes_requested: "CHANGES_REQUESTED",
  pending: "REVIEW_REQUIRED",
};

const ROLLUP: Record<SamplePr["ci"], string | null> = {
  passing: "SUCCESS",
  failing: "FAILURE",
  pending: "PENDING",
  none: null,
};

type Role = "mine" | "requested" | "reviewed";

// Activity by others for a sample PR: `newActivity` says how many comments, reviews and commits,
// spaced ten minutes apart counting back from the fixed time, so all are later than a baseline a day
// before it (the inbox badge shows them once the PR has been opened).
function sampleActivity(pr: SamplePr, now: Date): ActivityInput {
  const at = (index: number) =>
    new Date(now.getTime() - (index + 1) * 10 * 60_000).toISOString();
  const { comments, reviews, commits } = pr.newActivity;
  return {
    comments: Array.from({ length: comments }, (_, i) => ({
      at: at(i),
      by: "priya-nair",
    })),
    reviews: Array.from({ length: reviews }, (_, i) => ({
      at: at(i + comments),
      by: "tomas-berg",
    })),
    commits: Array.from({ length: commits }, (_, i) => ({
      at: at(i + comments + reviews),
      author: "priya-nair",
    })),
  };
}

// Extra activity of the `later` variant, by PR number: what happened after the first round.
// Times are before the fixed clock and after a baseline set 45 minutes back (see e2e `ageOpenState`).
const LATER: Record<number, ActivityInput> = {
  // F1: a comment, a review and a commit by others, and one comment by me (never counted).
  482: {
    comments: [
      { at: "2026-12-10T07:30:00.000Z", by: "priya-nair" },
      { at: "2026-12-10T07:35:00.000Z", by: ME },
    ],
    reviews: [{ at: "2026-12-10T07:40:00.000Z", by: "tomas-berg" }],
    commits: [{ at: "2026-12-10T07:50:00.000Z", author: "priya-nair" }],
  },
  // F2: one commit.
  1207: { commits: [{ at: "2026-12-10T07:45:00.000Z", author: "priya-nair" }] },
};

function node(pr: SamplePr, role: Role, now: Date, n: number, later = false) {
  const repo = `${pr.repository.owner}/${pr.repository.name}`;
  const threads = pr.unresolvedThreads;
  const shown = Math.min(threads, 100);
  const headOid = oid(n);
  return {
    __typename: "PullRequest",
    id: `PR_${pr.id}`,
    number: pr.number,
    title: pr.title,
    url: `https://github.com/${repo}/pull/${pr.number}`,
    isDraft: pr.isDraft,
    updatedAt: new Date(
      now.getTime() - pr.updatedOffsetMinutes * 60_000,
    ).toISOString(),
    repository: { nameWithOwner: repo },
    author: { login: pr.author.login },
    headRefName: pr.branch.head,
    baseRefName: pr.branch.base,
    headRefOid: headOid,
    changedFiles: pr.changedFiles,
    additions: pr.additions,
    deletions: pr.deletions,
    reviewDecision: REVIEW_DECISION[pr.review],
    latestOpinionatedReviews: { nodes: [] },
    ...activityFields(
      mergeActivity(
        sampleActivity(pr, now),
        later ? LATER[pr.number] : undefined,
      ),
      {
        oid: headOid,
        rollup: ROLLUP[pr.ci],
        reviewTotal: 1,
      },
    ),
    // A reviewed PR whose head has moved since my review.
    viewerLatestReview:
      role === "reviewed" ? { commit: { oid: oid(n, "b") } } : null,
    reviewThreads: {
      totalCount: threads,
      pageInfo: {
        hasNextPage: threads > 100,
        endCursor: threads > 100 ? "t1" : null,
      },
      nodes: Array.from({ length: shown }, () => ({ isResolved: false })),
    },
    totalCommentsCount: 1,
  };
}

function mergeActivity(
  base: ActivityInput,
  extra: ActivityInput | undefined,
): ActivityInput {
  return {
    comments: [...(base.comments ?? []), ...(extra?.comments ?? [])],
    reviews: [...(base.reviews ?? []), ...(extra?.reviews ?? [])],
    commits: [...(base.commits ?? []), ...(extra?.commits ?? [])],
  };
}

function searchPages(
  query: string,
  nodes: object[],
  total: number,
  variant?: Fixture["variant"],
): Fixture[] {
  const pages: Fixture[] = [];
  const count = Math.max(1, Math.ceil(nodes.length / PAGE));
  for (let page = 0; page < count; page += 1) {
    const last = page === count - 1;
    pages.push(
      fixture(
        {
          method: "POST",
          path: "/graphql",
          operation: "InboxSearch",
          variables: { q: query, after: page === 0 ? null : `cursor-${page}` },
        },
        {
          data: {
            search: {
              issueCount: total,
              pageInfo: {
                hasNextPage: !last,
                endCursor: last ? null : `cursor-${page + 1}`,
              },
              nodes: nodes.slice(page * PAGE, (page + 1) * PAGE),
            },
          },
        },
        {},
        undefined,
        variant,
      ),
    );
  }
  return pages;
}

export function buildSampleFixtures(now: Date): Fixture[] {
  const mine = SAMPLE_PRS.filter((pr) => pr.tab === "mine");
  const review = SAMPLE_PRS.filter((pr) => pr.tab === "review");
  const reviewed = review.filter((pr) =>
    pr.labels.includes("changed_since_my_review"),
  );
  const requested = review.filter(
    (pr) => !pr.labels.includes("changed_since_my_review"),
  );

  // The three lists, node by node; `later` adds the second round of activity (see LATER).
  const buildNodes = (later: boolean) => {
    let n = 0;
    const mineNodes = mine.map((pr) => node(pr, "mine", now, (n += 1), later));
    const requestedNodes = requested.map((pr) =>
      node(pr, "requested", now, (n += 1), later),
    );
    // One seed-only, oldest PR whose title is markup: it must show as plain text (spec FR-027).
    const markup: SamplePr = {
      ...requested[0],
      id: "markup-01",
      number: 9999,
      title: MARKUP_TITLE,
      labels: [],
      isDraft: false,
      updatedOffsetMinutes: 60 * 24 * 30,
      newActivity: { comments: 0, reviews: 0, commits: 0 },
    };
    requestedNodes.push(node(markup, "requested", now, (n += 1), later));
    const reviewedNodes = reviewed.map((pr) =>
      node(pr, "reviewed", now, (n += 1), later),
    );
    return { mineNodes, requestedNodes, reviewedNodes };
  };
  const { mineNodes, requestedNodes, reviewedNodes } = buildNodes(false);
  const later = buildNodes(true);
  const repoKeys = new Set(
    SAMPLE_PRS.map((pr) => `${pr.repository.owner}/${pr.repository.name}`),
  );
  const owners = [...new Set(SAMPLE_PRS.map((pr) => pr.repository.owner))];
  for (const owner of owners) {
    for (let i = 1; i <= 6; i += 1) repoKeys.add(`${owner}/extra-service-${i}`);
  }
  const repos = [...repoKeys].sort().map((key, index) => {
    const [owner, name] = key.split("/");
    return {
      name,
      private: index % 3 === 0,
      archived: index % 11 === 0,
      owner: { login: owner },
    };
  });

  const fixtures: Fixture[] = [
    fixture(
      { method: "GET", path: "/user" },
      { login: SAMPLE_LOGIN, id: 1, type: "User" },
      { "x-oauth-scopes": "read:org, repo" },
    ),
    fixture(
      { method: "GET", path: "/user/repos", query: { page: "1" } },
      repos,
    ),
    ...searchPages(
      `is:pr is:open author:${SAMPLE_LOGIN}`,
      mineNodes,
      mineNodes.length,
    ),
    ...searchPages(
      `is:pr is:open review-requested:${SAMPLE_LOGIN}`,
      requestedNodes,
      requestedNodes.length,
    ),
    ...searchPages(
      `is:pr is:open assignee:${SAMPLE_LOGIN} -author:${SAMPLE_LOGIN}`,
      [],
      0,
    ),
    ...searchPages(
      `is:pr is:open reviewed-by:${SAMPLE_LOGIN} -author:${SAMPLE_LOGIN}`,
      reviewedNodes,
      reviewedNodes.length,
    ),
    // The `later` variant: the same lists with one more round of activity on F1 and F2.
    ...searchPages(
      `is:pr is:open author:${SAMPLE_LOGIN}`,
      later.mineNodes,
      later.mineNodes.length,
      "later",
    ),
    ...searchPages(
      `is:pr is:open review-requested:${SAMPLE_LOGIN}`,
      later.requestedNodes,
      later.requestedNodes.length,
      "later",
    ),
  ];

  // The PRs with more than 100 review threads need a second page of threads.
  for (const pr of SAMPLE_PRS.filter((p) => p.unresolvedThreads > 100)) {
    fixtures.push(
      fixture(
        {
          method: "POST",
          path: "/graphql",
          operation: "PrThreads",
          variables: { id: `PR_${pr.id}`, after: "t1" },
        },
        {
          data: {
            node: {
              reviewThreads: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: Array.from(
                  { length: pr.unresolvedThreads - 100 },
                  () => ({
                    isResolved: false,
                  }),
                ),
              },
            },
          },
        },
      ),
    );
  }
  return fixtures;
}
