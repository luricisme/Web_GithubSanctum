import { parsePrAddress, type PrRef } from "@/lib/pr/address";
import type { ErrorCode } from "@/lib/inbox/messages";
import type { GithubClient } from "../client";
import { GithubError, toGithubError } from "../errors";
import { now } from "@/server/clock";
import {
  mapDetailState,
  mapPrDetail,
  safeGithubUrl,
  type RawPrDetail,
} from "../map";
import {
  prDetailNodeSchema,
  prDetailResponseSchema,
  prReviewThreadsPageSchema,
  prStateSchema,
  prTimelinePageSchema,
  restFilesPageSchema,
  type RestFileItem,
} from "../schemas";
import { runQuery, type Collected } from "./pull-requests";

// The PR detail (feature 004, contracts/github-operations.md): one GraphQL document for the header,
// the timeline and the review threads, follow-up pages for the rest, and REST for the changed files
// (the only source of each file's patch and blob sha). Read-only: `query` documents and `GET`.

const TIMELINE_FIELDS = /* GraphQL */ `
  pageInfo {
    hasNextPage
    endCursor
  }
  nodes {
    __typename
    ... on IssueComment {
      id
      body
      createdAt
      url
      author {
        login
      }
    }
    ... on PullRequestReview {
      id
      state
      body
      submittedAt
      url
      author {
        login
      }
      comments {
        totalCount
      }
    }
    ... on PullRequestCommit {
      id
      url
      commit {
        oid
        messageHeadline
        authoredDate
        author {
          name
          user {
            login
          }
        }
        committer {
          user {
            login
          }
        }
      }
    }
  }
`;

const THREAD_FIELDS = /* GraphQL */ `
  pageInfo {
    hasNextPage
    endCursor
  }
  nodes {
    id
    isResolved
    isOutdated
    path
    line
    startLine
    originalLine
    originalStartLine
    diffSide
    startDiffSide
    resolvedBy {
      login
    }
    comments(first: 50) {
      totalCount
      nodes {
        id
        body
        createdAt
        url
        diffHunk
        author {
          login
        }
      }
    }
  }
`;

const TIMELINE_TYPES =
  "[ISSUE_COMMENT, PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT]";

const PR_DETAIL = /* GraphQL */ `
  query PrDetail($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        id
        number
        title
        url
        state
        merged
        isDraft
        body
        createdAt
        updatedAt
        author {
          login
        }
        baseRefName
        headRefName
        headRefOid
        isCrossRepository
        reviewDecision
        changedFiles
        additions
        deletions
        commits(last: 1) {
          nodes {
            commit {
              statusCheckRollup {
                state
              }
            }
          }
        }
        timelineItems(first: 100, itemTypes: ${TIMELINE_TYPES}) {
          totalCount
          ${TIMELINE_FIELDS}
        }
        reviewThreads(first: 100) {
          totalCount
          ${THREAD_FIELDS}
        }
      }
    }
    viewer {
      login
    }
  }
`;

const PR_TIMELINE = /* GraphQL */ `
  query PrTimeline($id: ID!, $after: String) {
    node(id: $id) {
      ... on PullRequest {
        timelineItems(first: 100, after: $after, itemTypes: ${TIMELINE_TYPES}) {
          ${TIMELINE_FIELDS}
        }
      }
    }
  }
`;

const PR_REVIEW_THREADS = /* GraphQL */ `
  query PrReviewThreads($id: ID!, $after: String) {
    node(id: $id) {
      ... on PullRequest {
        reviewThreads(first: 100, after: $after) {
          ${THREAD_FIELDS}
        }
      }
    }
  }
`;

// 1,000 timeline items, 500 threads and GitHub's own 3,000 files (30 pages of 100).
const MAX_TIMELINE_PAGES = 10;
const MAX_THREAD_PAGES = 5;
const MAX_FILE_PAGES = 30;
const FILES_PER_PAGE = 100;

export type PrDetailResult =
  | { kind: "open"; detail: RawPrDetail; partial: ErrorCode[] }
  | { kind: "ended"; state: "merged" | "closed"; url: string | null };

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

/** The follow-up pages of one connection, up to `maxPages` in all (the first page counts). */
async function readPages(options: {
  first: { nodes: unknown[]; pageInfo: PageInfo };
  maxPages: number;
  next: (after: string) => Promise<{ nodes: unknown[]; pageInfo: PageInfo }>;
}): Promise<{ nodes: unknown[]; truncated: boolean }> {
  const nodes = [...options.first.nodes];
  let info = options.first.pageInfo;
  let pages = 1;
  while (info.hasNextPage && info.endCursor && pages < options.maxPages) {
    const page = await options.next(info.endCursor);
    nodes.push(...page.nodes);
    info = page.pageInfo;
    pages += 1;
  }
  return { nodes, truncated: info.hasNextPage };
}

async function readFiles(
  client: GithubClient,
  ref: PrRef,
): Promise<{ files: RestFileItem[]; truncated: boolean }> {
  const files: RestFileItem[] = [];
  for (let page = 1; page <= MAX_FILE_PAGES; page += 1) {
    let data: unknown;
    try {
      ({ data } = await client.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/files",
        {
          owner: ref.owner,
          repo: ref.repo,
          pull_number: ref.number,
          per_page: FILES_PER_PAGE,
          page,
        },
      ));
    } catch (error) {
      throw toGithubError(error, now());
    }
    const parsed = restFilesPageSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    files.push(...parsed.data);
    if (parsed.data.length < FILES_PER_PAGE) return { files, truncated: false };
  }
  // 30 full pages: GitHub stops listing here, so the list may be partial.
  return { files, truncated: true };
}

/**
 * The detail of one pull request. An open PR gives its content; a merged or closed one gives only
 * its state and address (the app no longer tracks it, spec FR-004). A PR that cannot be found or
 * read raises `pr_not_found`, which is also what an invalid reference raises, before any request.
 */
export async function fetchPrDetail(
  client: GithubClient,
  ref: PrRef,
): Promise<PrDetailResult> {
  const checked = parsePrAddress({
    owner: ref.owner,
    repo: ref.repo,
    number: String(ref.number),
  });
  if (!checked) throw new GithubError("pr_not_found");

  const collected: Collected = { partial: new Set(), sso: new Set() };
  const data = await runQuery(
    client,
    PR_DETAIL,
    { owner: checked.owner, name: checked.repo, number: checked.number },
    collected,
  );
  const response = prDetailResponseSchema.safeParse(data);
  if (!response.success) throw new GithubError("unknown");
  const raw = response.data.repository?.pullRequest;
  if (!raw) throw new GithubError("pr_not_found");

  const state = prStateSchema.safeParse(raw);
  if (!state.success) throw new GithubError("unknown");
  const mapped = mapDetailState(state.data.state);
  if (mapped !== "open") {
    return {
      kind: "ended",
      state: mapped,
      url: state.data.url ? safeGithubUrl(state.data.url) : null,
    };
  }

  const parsed = prDetailNodeSchema.safeParse(raw);
  if (!parsed.success) throw new GithubError("unknown");
  const node = parsed.data;

  const [timeline, threads, files] = await Promise.all([
    readPages({
      first: node.timelineItems,
      maxPages: MAX_TIMELINE_PAGES,
      next: async (after) => {
        const page = prTimelinePageSchema.safeParse(
          await runQuery(
            client,
            PR_TIMELINE,
            { id: node.id, after },
            collected,
          ),
        );
        if (!page.success || !page.data.node) throw new GithubError("unknown");
        return page.data.node.timelineItems;
      },
    }),
    readPages({
      first: node.reviewThreads,
      maxPages: MAX_THREAD_PAGES,
      next: async (after) => {
        const page = prReviewThreadsPageSchema.safeParse(
          await runQuery(
            client,
            PR_REVIEW_THREADS,
            { id: node.id, after },
            collected,
          ),
        );
        if (!page.success || !page.data.node) throw new GithubError("unknown");
        return page.data.node.reviewThreads;
      },
    }),
    readFiles(client, checked),
  ]);

  const detail = mapPrDetail({
    node,
    ref: checked,
    viewerLogin: response.data.viewer.login,
    timelineNodes: timeline.nodes,
    threadNodes: threads.nodes,
    files: files.files,
    truncated: {
      timeline: timeline.truncated,
      threads: threads.truncated,
      files: files.truncated,
    },
  });
  if (!detail) throw new GithubError("unknown");
  return { kind: "open", detail, partial: [...collected.partial] };
}
