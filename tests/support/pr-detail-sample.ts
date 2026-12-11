import type { RawPrDetail } from "@/server/github";

// A small valid PR detail for tests that need one without going through GitHub fixtures
// (loader, actions and lifecycle tests). All names are fictional.

export const SAMPLE_REF = {
  owner: "lumen-works",
  repo: "billing-api",
  number: 482,
};
export const SAMPLE_NODE_ID = "PR_mine-01";

export const PATCH_A = "@@ -1,2 +1,2 @@\n context\n-old\n+new";

export function sampleDetail(over: Partial<RawPrDetail> = {}): RawPrDetail {
  return {
    nodeId: SAMPLE_NODE_ID,
    owner: SAMPLE_REF.owner,
    repo: SAMPLE_REF.repo,
    number: SAMPLE_REF.number,
    title: "Add proration for mid-cycle plan changes",
    url: "https://github.com/lumen-works/billing-api/pull/482",
    state: "open",
    isDraft: false,
    isFork: false,
    author: "alex-rivera",
    base: "main",
    head: "feature/mine-01",
    headOid: "c000000000000000000000000000000000000482",
    ci: "passing",
    review: "pending",
    body: "Body",
    bodyTruncated: false,
    createdAt: "2026-12-08T08:00:00.000Z",
    updatedAt: "2026-12-10T07:30:00.000Z",
    viewerLogin: "alex-rivera",
    timeline: [
      {
        kind: "comment",
        id: "IC_1",
        author: "priya-nair",
        createdAt: "2026-12-09T08:20:00.000Z",
        body: "A comment",
        bodyTruncated: false,
        url: "https://github.com/lumen-works/billing-api/pull/482#c1",
      },
      {
        kind: "review",
        id: "PRR_1",
        author: "priya-nair",
        submittedAt: "2026-12-09T09:00:00.000Z",
        verdict: "changes_requested",
        body: "Please fix",
        bodyTruncated: false,
        lineComments: 1,
        url: null,
      },
      {
        kind: "commit",
        id: "PRC_1",
        oid: "abcdef0123456789",
        headline: "A commit",
        author: "alex-rivera",
        authoredAt: "2026-12-09T10:00:00.000Z",
        url: null,
      },
    ],
    timelineTruncated: false,
    files: [
      {
        path: "src/a.ts",
        previousPath: null,
        changeType: "modified",
        additions: 1,
        deletions: 1,
        sha: "sha-a-1",
        diff: { kind: "text", patch: PATCH_A },
      },
      {
        path: "src/b.ts",
        previousPath: null,
        changeType: "added",
        additions: 1,
        deletions: 0,
        sha: "sha-b-1",
        diff: { kind: "text", patch: "@@ -0,0 +1,1 @@\n+x" },
      },
    ],
    filesTruncated: false,
    totals: { files: 2, additions: 2, deletions: 1 },
    threads: [
      {
        id: "PRT_1",
        path: "src/a.ts",
        side: "right",
        line: 2,
        startLine: null,
        originalLine: 2,
        isResolved: false,
        isOutdated: false,
        resolvedBy: null,
        diffHunk: PATCH_A,
        comments: [
          {
            id: "TC_1",
            author: "priya-nair",
            createdAt: "2026-12-09T08:05:00.000Z",
            body: "Why?",
            url: null,
          },
        ],
        commentsTotal: 1,
      },
    ],
    threadsTruncated: false,
    ...over,
  };
}
