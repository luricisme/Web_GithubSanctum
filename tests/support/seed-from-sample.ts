import { SAMPLE_PRS } from "@/lib/inbox/sample-data";
import type { SamplePr } from "@/lib/inbox/schema";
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
): Fixture {
  return {
    request,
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

function node(pr: SamplePr, role: Role, now: Date, n: number) {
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
    commits: {
      nodes: [
        {
          commit: {
            oid: headOid,
            statusCheckRollup: ROLLUP[pr.ci] ? { state: ROLLUP[pr.ci] } : null,
          },
        },
      ],
    },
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
    reviews: { totalCount: 1 },
  };
}

function searchPages(query: string, nodes: object[], total: number): Fixture[] {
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

  let n = 0;
  const mineNodes = mine.map((pr) => node(pr, "mine", now, (n += 1)));
  const requestedNodes = requested.map((pr) =>
    node(pr, "requested", now, (n += 1)),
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
  };
  requestedNodes.push(node(markup, "requested", now, (n += 1)));
  const reviewedNodes = reviewed.map((pr) =>
    node(pr, "reviewed", now, (n += 1)),
  );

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
      `is:pr is:open reviewed-by:${SAMPLE_LOGIN} -author:${SAMPLE_LOGIN}`,
      reviewedNodes,
      reviewedNodes.length,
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
