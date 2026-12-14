import { z } from "zod";
import { parsePrAddress, type PrRef } from "@/lib/pr/address";
import type { ReviewThread } from "@/lib/pr/schema";
import { prTargetSchema, type PrTarget } from "@/lib/ai/types";
import type { GithubClient } from "../client";
import { isAnchored, type Anchors } from "@/lib/ai/anchor";
import { safeRelativePath } from "@/lib/ai/anchor-paths";
import { MAX_COMMENT, MAX_SUMMARY } from "@/lib/review/limits";
import { now } from "@/server/clock";
import { GithubError, toGithubError, toWriteError } from "../errors";
import { mapDetailState, mapThreadNode, safeGithubUrl } from "../map";
import { THREAD_FIELDS } from "./pr-detail";
import { runQuery } from "./pull-requests";

// The GitHub operations of the review flow (feature 007, contracts/github-review-operations.md). Every
// input is validated before a request leaves; every response is parsed with Zod, and a shape that does
// not parse is the `unknown` failure. Reads only in this part of the file: GraphQL `query` documents and
// `GET`. The two writes of the feature (`createReview` and `deletePendingReview`) are further down,
// behind the confirm step of Submit; they are the only writes this module makes.

const checked = (ref: PrRef): PrRef => {
  const parsed = parsePrAddress({
    owner: ref.owner,
    repo: ref.repo,
    number: String(ref.number),
  });
  if (!parsed) throw new GithubError("pr_not_found");
  return parsed;
};

// ---------------------------------------------------------------- the target of a run

const REVIEW_TARGET = /* GraphQL */ `
  query ReviewTarget($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        id
        state
        isDraft
        title
        body
        headRefName
        headRefOid
        baseRefName
        baseRefOid
        isCrossRepository
        headRepository {
          nameWithOwner
        }
        baseRepository {
          nameWithOwner
          url
        }
        author {
          login
        }
      }
    }
    viewer {
      login
    }
  }
`;

const reviewTargetResponse = z.object({
  repository: z
    .object({
      pullRequest: z
        .object({
          id: z.string().min(1),
          state: z.string(),
          isDraft: z.boolean().default(false),
          title: z.string().default(""),
          body: z.string().nullable().default(""),
          headRefName: z.string().min(1),
          headRefOid: z.string(),
          baseRefName: z.string().min(1),
          baseRefOid: z.string(),
          headRepository: z
            .object({ nameWithOwner: z.string() })
            .nullable()
            .optional(),
          baseRepository: z
            .object({ nameWithOwner: z.string(), url: z.string() })
            .nullable()
            .optional(),
          author: z.object({ login: z.string() }).nullable().optional(),
        })
        .nullable(),
    })
    .nullable(),
  viewer: z.object({ login: z.string().min(1) }),
});

export type ReviewTargetResult =
  | {
      kind: "open";
      target: PrTarget;
      nodeId: string;
      authorLogin: string;
      viewerLogin: string;
      isDraft: boolean;
      title: string;
      body: string;
    }
  | { kind: "ended"; state: "merged" | "closed" };

/**
 * What a review run needs to know about one PR, fresh: its current head and base, the repositories and
 * who wrote it. `cloneUrl` is the BASE repository's address: the PR head is fetched from
 * `refs/pull/<n>/head` there, so a fork PR needs no second remote. A merged or closed PR is `ended`.
 */
export async function fetchReviewTarget(
  client: GithubClient,
  ref: PrRef,
): Promise<ReviewTargetResult> {
  const pr = checked(ref);
  const data = await runQuery(
    client,
    REVIEW_TARGET,
    { owner: pr.owner, name: pr.repo, number: pr.number },
    { partial: new Set(), sso: new Set() },
  );
  const parsed = reviewTargetResponse.safeParse(data);
  if (!parsed.success) throw new GithubError("unknown");
  const raw = parsed.data.repository?.pullRequest;
  if (!raw) throw new GithubError("pr_not_found");

  const state = mapDetailState(raw.state);
  if (state !== "open") return { kind: "ended", state };

  const baseRepo =
    raw.baseRepository?.nameWithOwner ?? `${pr.owner}/${pr.repo}`;
  const baseUrl = raw.baseRepository?.url ?? `https://github.com/${baseRepo}`;
  const target = prTargetSchema.safeParse({
    owner: pr.owner,
    repo: pr.repo,
    number: pr.number,
    headOid: raw.headRefOid,
    baseOid: raw.baseRefOid,
    headRefName: raw.headRefName,
    baseRefName: raw.baseRefName,
    // A fork whose repository was deleted still has its head at refs/pull/<n>/head on the base.
    headRepo: raw.headRepository?.nameWithOwner ?? baseRepo,
    baseRepo,
    cloneUrl: baseUrl.endsWith(".git") ? baseUrl : `${baseUrl}.git`,
  });
  if (!target.success) throw new GithubError("unknown");
  return {
    kind: "open",
    target: {
      ...target.data,
      owner: pr.owner,
      repo: pr.repo,
      number: pr.number,
    },
    nodeId: raw.id,
    authorLogin: raw.author?.login ?? "",
    viewerLogin: parsed.data.viewer.login,
    isDraft: raw.isDraft,
    title: raw.title,
    body: raw.body ?? "",
  };
}

// ---------------------------------------------------------------- the threads of other reviewers

const REVIEW_THREADS = /* GraphQL */ `
  query ReviewThreads($owner: String!, $name: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        reviewThreads(first: 100, after: $after) {
          ${THREAD_FIELDS}
        }
      }
    }
  }
`;

const reviewThreadsResponse = z.object({
  repository: z
    .object({
      pullRequest: z
        .object({
          reviewThreads: z.object({
            pageInfo: z.object({
              hasNextPage: z.boolean(),
              endCursor: z.string().nullable(),
            }),
            nodes: z.array(z.unknown()).default([]),
          }),
        })
        .nullable(),
    })
    .nullable(),
});

const MAX_THREAD_PAGES = 5;

/** The review threads of a PR, for the "similar thread exists" mark; no timeline, no files. */
export async function fetchReviewThreads(
  client: GithubClient,
  ref: PrRef,
): Promise<ReviewThread[]> {
  const pr = checked(ref);
  const threads: ReviewThread[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_THREAD_PAGES; page += 1) {
    const data = await runQuery(
      client,
      REVIEW_THREADS,
      { owner: pr.owner, name: pr.repo, number: pr.number, after },
      { partial: new Set(), sso: new Set() },
    );
    const parsed = reviewThreadsResponse.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    const connection = parsed.data.repository?.pullRequest?.reviewThreads;
    if (!connection) throw new GithubError("pr_not_found");
    for (const node of connection.nodes) {
      const thread = mapThreadNode(node);
      if (thread) threads.push(thread);
    }
    if (!connection.pageInfo.hasNextPage) break;
    after = connection.pageInfo.endCursor;
    if (after === null) break;
  }
  return threads;
}

// ---------------------------------------------------------------- the state of PRs by node id

const PR_STATES = /* GraphQL */ `
  query PrStates($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on PullRequest {
        id
        state
      }
    }
  }
`;

const prStatesResponse = z.object({
  nodes: z
    .array(
      z
        .object({ id: z.string().min(1), state: z.string() })
        .partial()
        .nullable(),
    )
    .default([]),
});

const STATES_PER_CALL = 50;

/**
 * Whether each PR is still open, by node id (the daily reconcile of drafts, research R11). A node that
 * is not a PR, or that GitHub no longer returns, is left out of the answer. Read-only: a GraphQL query.
 */
export async function fetchPrStates(
  client: GithubClient,
  nodeIds: readonly string[],
): Promise<Record<string, "open" | "merged" | "closed">> {
  const out: Record<string, "open" | "merged" | "closed"> = {};
  for (let i = 0; i < nodeIds.length; i += STATES_PER_CALL) {
    const ids = nodeIds.slice(i, i + STATES_PER_CALL);
    const data = await runQuery(
      client,
      PR_STATES,
      { ids },
      { partial: new Set(), sso: new Set() },
    );
    const parsed = prStatesResponse.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    for (const node of parsed.data.nodes) {
      if (node?.id && node.state) out[node.id] = mapDetailState(node.state);
    }
  }
  return out;
}

// ---------------------------------------------------------------- my reviews on a PR

const reviewsPageSchema = z.array(
  z.object({
    id: z.number().int(),
    user: z.object({ login: z.string() }).nullable().optional(),
    state: z.string(),
    submitted_at: z.string().nullable().optional(),
    commit_id: z.string().nullable().optional(),
    html_url: z.string().optional(),
    body: z.string().nullable().optional(),
  }),
);
export type ReviewListItem = z.infer<typeof reviewsPageSchema>[number];

const MAX_REVIEW_PAGES = 5;

/** My reviews on the PR, oldest first (GitHub's order), up to 500. Read-only: `GET`. */
async function listReviews(
  client: GithubClient,
  ref: PrRef,
  viewerLogin: string,
): Promise<ReviewListItem[]> {
  const mine: ReviewListItem[] = [];
  for (let page = 1; page <= MAX_REVIEW_PAGES; page += 1) {
    let data: unknown;
    try {
      ({ data } = await client.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
        {
          owner: ref.owner,
          repo: ref.repo,
          pull_number: ref.number,
          per_page: 100,
          page,
        },
      ));
    } catch (error) {
      throw toGithubError(error, now());
    }
    const parsed = reviewsPageSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    const wanted = viewerLogin.toLowerCase();
    mine.push(
      ...parsed.data.filter((r) => r.user?.login.toLowerCase() === wanted),
    );
    if (parsed.data.length < 100) break;
  }
  return mine;
}

const reviewCommentsSchema = z.array(
  z.object({ id: z.number().int() }).passthrough(),
);

async function countReviewComments(
  client: GithubClient,
  ref: PrRef,
  reviewId: number,
): Promise<number> {
  let total = 0;
  for (let page = 1; page <= 10; page += 1) {
    let data: unknown;
    try {
      ({ data } = await client.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews/{review_id}/comments",
        {
          owner: ref.owner,
          repo: ref.repo,
          pull_number: ref.number,
          review_id: reviewId,
          per_page: 100,
          page,
        },
      ));
    } catch (error) {
      throw toGithubError(error, now());
    }
    const parsed = reviewCommentsSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    total += parsed.data.length;
    if (parsed.data.length < 100) break;
  }
  return total;
}

/**
 * Looks for the review a submit may or may not have created (research R8): one of mine, not pending,
 * submitted no earlier than a minute before the attempt began, on the same commit and with the same
 * number of comments. Returns it, or null when GitHub shows none.
 */
export async function findSubmittedReview(
  client: GithubClient,
  ref: PrRef,
  viewerLogin: string,
  match: { since: Date; commitId: string; commentCount: number },
): Promise<{ id: number; url: string } | null> {
  const from = match.since.getTime() - 60_000;
  const candidates = (
    await listReviews(client, checked(ref), viewerLogin)
  ).filter(
    (r) =>
      r.state.toUpperCase() !== "PENDING" &&
      r.commit_id === match.commitId &&
      r.submitted_at != null &&
      Date.parse(r.submitted_at) >= from,
  );
  for (const review of candidates.reverse()) {
    if (
      (await countReviewComments(client, ref, review.id)) !== match.commentCount
    )
      continue;
    const url = review.html_url ? safeGithubUrl(review.html_url) : null;
    if (url) return { id: review.id, url };
  }
  return null;
}

// ---------------------------------------------------------------- the two writes

export type ReviewComment = {
  path: string;
  /** The exact text posted: the comment, then its suggestion block, nothing appended. */
  body: string;
  line: number;
  side: "LEFT" | "RIGHT";
  startLine?: number;
};

export type CreateReviewInput = {
  /** The head the comments were validated against; GitHub anchors them to it. */
  commitId: string;
  event: "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
  body: string;
  comments: ReviewComment[];
};

const createInput = z.object({
  commitId: z.string().regex(/^[0-9a-f]{40}$/),
  event: z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]),
  body: z.string().max(MAX_SUMMARY),
  comments: z
    .array(
      z.object({
        path: z.string().min(1),
        body: z.string().min(1).max(MAX_COMMENT),
        line: z.number().int().min(1),
        side: z.enum(["LEFT", "RIGHT"]),
        startLine: z.number().int().min(1).optional(),
      }),
    )
    .max(1000),
});

const createdSchema = z.object({ id: z.number().int(), html_url: z.string() });

/**
 * Posts ONE review with all its comments in ONE request (constitution XIV, spec FR-028). Everything is
 * checked before a request leaves: the shape and sizes, that Request changes has something to say, that
 * an empty Comment is refused, and, when the caller passes the anchors it just read, that every position is
 * in the diff. No retry. A request that never got an answer is `outcome_unknown`, because GitHub may
 * have taken it (research R7, R8).
 */
export async function createReview(
  client: GithubClient,
  ref: PrRef,
  input: CreateReviewInput,
  options: { anchors?: Anchors } = {},
): Promise<{ id: number; url: string }> {
  const target = checked(ref);
  const parsed = createInput.safeParse(input);
  if (!parsed.success) throw new GithubError("review_rejected");
  const review = parsed.data;
  if (
    review.event === "REQUEST_CHANGES" &&
    review.body.trim() === "" &&
    review.comments.length === 0
  )
    throw new GithubError("review_rejected");
  if (
    review.event === "COMMENT" &&
    review.body.trim() === "" &&
    review.comments.length === 0
  )
    throw new GithubError("review_rejected");
  for (const comment of review.comments) {
    if (safeRelativePath(comment.path) !== comment.path)
      throw new GithubError("review_rejected");
    if (comment.startLine !== undefined && comment.startLine > comment.line)
      throw new GithubError("review_rejected");
    if (
      options.anchors &&
      !isAnchored(options.anchors, {
        path: comment.path,
        side: comment.side,
        line: comment.line,
        startLine: comment.startLine,
      })
    )
      throw new GithubError("review_rejected");
  }

  let data: unknown;
  try {
    ({ data } = await client.request(
      "POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
      {
        owner: target.owner,
        repo: target.repo,
        pull_number: target.number,
        commit_id: review.commitId,
        event: review.event,
        body: review.body,
        comments: review.comments.map((c) => ({
          path: c.path,
          body: c.body,
          line: c.line,
          side: c.side,
          ...(c.startLine !== undefined && c.startLine !== c.line
            ? { start_line: c.startLine, start_side: c.side }
            : {}),
        })),
      },
    ));
  } catch (error) {
    throw toWriteError(error, now());
  }
  // The review exists on GitHub from here on: an answer that cannot be read is not a failure to retry.
  const created = createdSchema.safeParse(data);
  const url = created.success ? safeGithubUrl(created.data.html_url) : null;
  if (!created.success || !url) throw new GithubError("outcome_unknown");
  return { id: created.data.id, url };
}

/**
 * Deletes my pending review (only inside a confirmed submit, after `fetchPendingReview` returned it
 * seconds before). A 404 is success: it is already gone.
 */
export async function deletePendingReview(
  client: GithubClient,
  ref: PrRef,
  reviewId: number,
): Promise<void> {
  const target = checked(ref);
  if (!Number.isInteger(reviewId) || reviewId <= 0)
    throw new GithubError("review_rejected");
  try {
    await client.request(
      "DELETE /repos/{owner}/{repo}/pulls/{pull_number}/reviews/{review_id}",
      {
        owner: target.owner,
        repo: target.repo,
        pull_number: target.number,
        review_id: reviewId,
      },
    );
  } catch (error) {
    const failure = (error ?? {}) as { status?: number };
    if (failure.status === 404) return;
    throw toWriteError(error, now());
  }
}

// ---------------------------------------------------------------- my pending review

const pendingCommentSchema = z.object({
  node_id: z.string().min(1),
  path: z.string().min(1),
  line: z.number().int().nullable().optional(),
  original_line: z.number().int().nullable().optional(),
  start_line: z.number().int().nullable().optional(),
  side: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  commit_id: z.string().nullable().optional(),
});
const pendingCommentsSchema = z.array(pendingCommentSchema);

export type PendingComment = {
  nodeId: string;
  path: string;
  /** The line the comment sits on now; the original line when the comment is outdated. */
  line: number;
  startLine: number | null;
  side: "LEFT" | "RIGHT";
  body: string;
  commitId: string;
  /** GitHub has no current position for it (the code it was written against changed). */
  outdated: boolean;
};

export type PendingReviewRead = {
  reviewId: number;
  body: string;
  comments: PendingComment[];
};

/**
 * My review on this PR that is still pending (GitHub allows one per person), with its comments (spec
 * US4, decision D4). Read-only: `GET`. A comment with no usable line is left out of the list rather than
 * invented a position.
 */
export async function fetchPendingReview(
  client: GithubClient,
  ref: PrRef,
  viewerLogin: string,
): Promise<PendingReviewRead | null> {
  const target = checked(ref);
  const pending = (await listReviews(client, target, viewerLogin)).find(
    (review) => review.state.toUpperCase() === "PENDING",
  );
  if (!pending) return null;
  const comments: PendingComment[] = [];
  for (let page = 1; page <= 10; page += 1) {
    let data: unknown;
    try {
      ({ data } = await client.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews/{review_id}/comments",
        {
          owner: target.owner,
          repo: target.repo,
          pull_number: target.number,
          review_id: pending.id,
          per_page: 100,
          page,
        },
      ));
    } catch (error) {
      throw toGithubError(error, now());
    }
    const parsed = pendingCommentsSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    for (const c of parsed.data) {
      const line = c.line ?? c.original_line ?? null;
      const path = safeRelativePath(c.path);
      if (line === null || line < 1 || path === null || !c.commit_id) continue;
      comments.push({
        nodeId: c.node_id,
        path,
        line,
        startLine:
          c.start_line && c.start_line >= 1 && c.start_line <= line
            ? c.start_line
            : null,
        side: c.side === "LEFT" ? "LEFT" : "RIGHT",
        body: c.body ?? "",
        commitId: c.commit_id,
        outdated: c.line == null,
      });
    }
    if (parsed.data.length < 100) break;
  }
  return { reviewId: pending.id, body: pending.body ?? "", comments };
}

// ---------------------------------------------------------------- "only changes since my last review"

const compareSchema = z.object({ status: z.string() });

export type ReviewContext = {
  /** My newest submitted (not pending) review on this PR. */
  lastReview: { id: number; commitId: string; submittedAt: string } | null;
  /**
   * The commit of that review is still an ancestor of the head, so "only changes since my last review" can
   * be offered. False when it is the head itself (nothing changed since), when it is gone (a force-push),
   * or when it cannot be compared.
   */
  sinceLastUsable: boolean;
};

/**
 * Where my last review stopped (research R6): my newest non-pending review and whether the range from its
 * commit to the head can be compared. One list of reviews and, only when the head moved, one compare.
 */
export async function fetchReviewContext(
  client: GithubClient,
  ref: PrRef,
  headOid: string,
  viewerLogin: string,
): Promise<ReviewContext> {
  const target = checked(ref);
  const last = (await listReviews(client, target, viewerLogin))
    .filter(
      (r) =>
        r.state.toUpperCase() !== "PENDING" && r.commit_id && r.submitted_at,
    )
    .sort(
      (a, b) =>
        Date.parse(a.submitted_at as string) -
        Date.parse(b.submitted_at as string),
    )
    .pop();
  if (!last || !last.commit_id || !last.submitted_at)
    return { lastReview: null, sinceLastUsable: false };
  const lastReview = {
    id: last.id,
    commitId: last.commit_id,
    submittedAt: last.submitted_at,
  };
  if (last.commit_id === headOid) return { lastReview, sinceLastUsable: false };
  try {
    const { data } = await client.request(
      "GET /repos/{owner}/{repo}/compare/{basehead}",
      {
        owner: target.owner,
        repo: target.repo,
        basehead: `${last.commit_id}...${headOid}`,
      },
    );
    const parsed = compareSchema.safeParse(data);
    return {
      lastReview,
      sinceLastUsable:
        parsed.success && ["ahead", "identical"].includes(parsed.data.status),
    };
  } catch (error) {
    // A commit GitHub no longer has is a 404 (or 422): the range cannot be offered, which is no failure.
    const status = (error as { status?: number } | null)?.status;
    if (status === 404 || status === 422)
      return { lastReview, sinceLastUsable: false };
    throw toGithubError(error, now());
  }
}
