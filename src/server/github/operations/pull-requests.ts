import type { ErrorCode } from "@/lib/inbox/messages";
import { now } from "@/server/clock";
import type { GithubClient } from "../client";
import { GithubError, toGithubError } from "../errors";
import {
  asPullRequestNode,
  countUnresolved,
  mapPullRequest,
  reviewedAndChanged,
  type PullRequestRecord,
} from "../map";
import { inboxSearchSchema, prThreadsSchema } from "../schemas";
import { ssoOrganizationsFrom } from "./repositories";

// Read-only GraphQL: `query` documents only, never a mutation (contracts/github-operations.md).

const INBOX_SEARCH = /* GraphQL */ `
  query InboxSearch($q: String!, $after: String) {
    search(query: $q, type: ISSUE, first: 50, after: $after) {
      issueCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        __typename
        ... on PullRequest {
          id
          number
          title
          url
          isDraft
          updatedAt
          repository {
            nameWithOwner
          }
          author {
            login
          }
          headRefName
          baseRefName
          headRefOid
          changedFiles
          additions
          deletions
          reviewDecision
          latestOpinionatedReviews(first: 50) {
            nodes {
              state
            }
          }
          lastCommit: commits(last: 1) {
            nodes {
              commit {
                oid
                statusCheckRollup {
                  state
                }
              }
            }
          }
          commits(last: 100) {
            nodes {
              commit {
                committedDate
                author {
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
          comments(last: 100) {
            nodes {
              createdAt
              author {
                login
              }
            }
          }
          viewerLatestReview {
            commit {
              oid
            }
          }
          reviewThreads(first: 100) {
            totalCount
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              isResolved
            }
          }
          totalCommentsCount
          reviews(last: 100) {
            totalCount
            nodes {
              state
              submittedAt
              author {
                login
              }
            }
          }
        }
      }
    }
  }
`;

const PR_THREADS = /* GraphQL */ `
  query PrThreads($id: ID!, $after: String) {
    node(id: $id) {
      ... on PullRequest {
        reviewThreads(first: 100, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            isResolved
          }
        }
      }
    }
  }
`;

export type ReviewRecord = PullRequestRecord & {
  reviewReason: "requested" | "reviewed_changed";
};

export type InboxPullRequests = {
  mine: PullRequestRecord[];
  review: ReviewRecord[];
  ssoOrganizations: string[];
  /** True when a search hit GitHub's 1,000-result limit, so some PRs are missing. */
  capped: boolean;
  /** Codes for data that could not be fetched (a partial result). */
  partial: ErrorCode[];
};

const PAGE_SIZE = 50;
const MAX_RESULTS = 1000;
const MAX_PAGES = MAX_RESULTS / PAGE_SIZE;
const MAX_THREAD_PAGES = 10;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

type GraphqlFailure = {
  data?: unknown;
  errors?: { type?: string }[];
  headers?: Record<string, string | number | undefined>;
};

export type Collected = { partial: Set<ErrorCode>; sso: Set<string> };

/** Runs one query. A response with data and errors is a partial result, not a failure. */
export async function runQuery(
  client: GithubClient,
  query: string,
  variables: Record<string, unknown>,
  collected: Collected,
): Promise<unknown> {
  try {
    return await client.graphql(query, variables);
  } catch (error) {
    const failure = (error ?? {}) as GraphqlFailure;
    const rateLimited = failure.errors?.some((e) => e.type === "RATE_LIMITED");
    if (failure.data && failure.errors?.length && !rateLimited) {
      for (const e of failure.errors) {
        collected.partial.add(
          e.type === "FORBIDDEN" ? "sso_required" : "partial",
        );
      }
      ssoOrganizationsFrom(failure.headers ?? {}).forEach((id) =>
        collected.sso.add(id),
      );
      return failure.data;
    }
    throw toGithubError(error, now());
  }
}

async function extraUnresolvedThreads(
  client: GithubClient,
  id: string,
  startCursor: string | null,
  collected: Collected,
): Promise<number> {
  let unresolved = 0;
  let after = startCursor;
  for (let page = 0; page < MAX_THREAD_PAGES; page += 1) {
    const data = await runQuery(client, PR_THREADS, { id, after }, collected);
    const parsed = prThreadsSchema.safeParse(data);
    if (!parsed.success || !parsed.data.node) throw new GithubError("unknown");
    unresolved += countUnresolved(parsed.data.node.reviewThreads.nodes);
    const info = parsed.data.node.reviewThreads.pageInfo;
    if (!info.hasNextPage) break;
    after = info.endCursor;
  }
  return unresolved;
}

/** Every pull request one search returns, mapped; reports the cap and any partial result. */
async function searchAll(
  client: GithubClient,
  viewerLogin: string,
  search: string,
  collected: Collected,
  capped: { value: boolean },
): Promise<{ record: PullRequestRecord; changedSinceMyReview: boolean }[]> {
  const found: { record: PullRequestRecord; changedSinceMyReview: boolean }[] =
    [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await runQuery(
      client,
      INBOX_SEARCH,
      { q: search, after },
      collected,
    );
    const parsed = inboxSearchSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    const { search: result } = parsed.data;
    if (result.issueCount > MAX_RESULTS) capped.value = true;

    for (const raw of result.nodes) {
      const node = asPullRequestNode(raw);
      if (!node) continue;
      const threads = node.reviewThreads;
      const extra = threads.pageInfo.hasNextPage
        ? await extraUnresolvedThreads(
            client,
            node.id,
            threads.pageInfo.endCursor,
            collected,
          )
        : 0;
      const record = mapPullRequest(node, extra, viewerLogin);
      if (record) {
        found.push({ record, changedSinceMyReview: reviewedAndChanged(node) });
      }
    }

    if (!result.pageInfo.hasNextPage) return found;
    after = result.pageInfo.endCursor;
  }
  capped.value = true;
  return found;
}

const unique = <T extends { nodeId: string }>(items: T[]): T[] => [
  ...new Map(items.map((item) => [item.nodeId, item])).values(),
];

/**
 * The open PRs involving the viewer: the ones they authored, the ones where their review (or their
 * team's) is requested, and the ones they reviewed that have new commits since. Scope settings
 * are applied later, when the inbox is read (research R1).
 */
export async function fetchInboxPullRequests(
  client: GithubClient,
  viewerLogin: string,
): Promise<InboxPullRequests> {
  if (!LOGIN.test(viewerLogin)) throw new GithubError("unknown");
  const collected: Collected = { partial: new Set(), sso: new Set() };
  const capped = { value: false };

  const mineFound = await searchAll(
    client,
    viewerLogin,
    `is:pr is:open author:${viewerLogin}`,
    collected,
    capped,
  );
  const requestedFound = await searchAll(
    client,
    viewerLogin,
    `is:pr is:open review-requested:${viewerLogin}`,
    collected,
    capped,
  );
  // Assigned to me by someone else counts as awaiting my review too (same "requested" reason).
  const assignedFound = await searchAll(
    client,
    viewerLogin,
    `is:pr is:open assignee:${viewerLogin} -author:${viewerLogin}`,
    collected,
    capped,
  );
  const reviewedFound = await searchAll(
    client,
    viewerLogin,
    `is:pr is:open reviewed-by:${viewerLogin} -author:${viewerLogin}`,
    collected,
    capped,
  );

  const mine = unique(mineFound.map((item) => item.record));
  const requested: ReviewRecord[] = unique(
    [...requestedFound, ...assignedFound].map((item) => item.record),
  ).map((record) => ({ ...record, reviewReason: "requested" as const }));
  const requestedIds = new Set(requested.map((record) => record.nodeId));
  const reviewed: ReviewRecord[] = unique(
    reviewedFound
      .filter((item) => item.changedSinceMyReview)
      .map((item) => item.record),
  )
    .filter((record) => !requestedIds.has(record.nodeId))
    .map((record) => ({
      ...record,
      reviewReason: "reviewed_changed" as const,
    }));

  const partial = new Set(collected.partial);
  if (capped.value) partial.add("result_cap");
  return {
    mine,
    review: [...requested, ...reviewed],
    ssoOrganizations: [...collected.sso],
    capped: capped.value,
    partial: [...partial],
  };
}
