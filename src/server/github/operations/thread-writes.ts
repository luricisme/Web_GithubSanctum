import { z } from "zod";
import { now } from "@/server/clock";
import type { GithubClient } from "../client";
import { GithubError, toWriteError } from "../errors";
import { safeGithubUrl } from "../map";

// The three writes of feature 009 (specs/009-resolve-comments-flow/contracts/github-writes.md): a reply on a
// review thread, resolving a thread, and a PR conversation comment. Only a confirmed reply step calls them.
// They live apart from pr-detail.ts, whose contract test requires that file to stay read-only. Variables only,
// never string interpolation; no retry here (the reply ledger decides whether a send may be repeated).

const NODE_ID = /^[A-Za-z0-9_=+/-]{4,200}$/;
const MAX_BODY = 65_536;

const idSchema = z.string().regex(NODE_ID);
const bodySchema = z
  .string()
  .refine((value) => value.trim() !== "" && value.length <= MAX_BODY);

const replyInput = z.strictObject({ threadId: idSchema, body: bodySchema });
const resolveInput = z.strictObject({ threadId: idSchema });
const commentInput = z.strictObject({ prNodeId: idSchema, body: bodySchema });

const commentNode = z.object({
  id: z.string().min(1),
  url: z.string().optional(),
});
const replyResponse = z.object({
  addPullRequestReviewThreadReply: z.object({ comment: commentNode }),
});
const resolveResponse = z.object({
  resolveReviewThread: z.object({
    thread: z.object({ id: z.string().min(1), isResolved: z.literal(true) }),
  }),
});
const commentResponse = z.object({
  addComment: z.object({ commentEdge: z.object({ node: commentNode }) }),
});

const REPLY = `mutation ReplyToThread($threadId: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $threadId, body: $body }) {
    comment { id url }
  }
}`;
const RESOLVE = `mutation ResolveThread($threadId: ID!) {
  resolveReviewThread(input: { threadId: $threadId }) {
    thread { id isResolved }
  }
}`;
const COMMENT = `mutation AddPrComment($subjectId: ID!, $body: String!) {
  addComment(input: { subjectId: $subjectId, body: $body }) {
    commentEdge { node { id url } }
  }
}`;

type GraphqlFailure = { errors?: { type?: string }[]; data?: unknown };

/** A GraphQL answer with `errors` reached GitHub and was refused, which is not an unknown outcome. */
function writeError(error: unknown): GithubError {
  const failure = (error ?? {}) as GraphqlFailure;
  const type = failure.errors?.[0]?.type;
  if (type === "NOT_FOUND") return new GithubError("pr_not_found");
  if (type === "FORBIDDEN" || type === "INSUFFICIENT_SCOPES")
    return new GithubError("access_denied");
  if (failure.errors?.length && type !== "RATE_LIMITED")
    return new GithubError("review_rejected");
  return toWriteError(error, now());
}

async function send(
  client: GithubClient,
  query: string,
  variables: Record<string, unknown>,
): Promise<unknown> {
  try {
    return await client.graphql(query, variables);
  } catch (error) {
    throw writeError(error);
  }
}

const rejected = () => new GithubError("review_rejected");

/** Adds a reply to a review thread. */
export async function replyToThread(
  client: GithubClient,
  input: { threadId: string; body: string },
): Promise<{ commentId: string; url: string | null }> {
  const parsed = replyInput.safeParse(input);
  if (!parsed.success) throw rejected();
  const data = await send(client, REPLY, {
    threadId: parsed.data.threadId,
    body: parsed.data.body,
  });
  // The reply exists on GitHub from here on: an answer that cannot be read is not a failure to retry.
  const read = replyResponse.safeParse(data);
  if (!read.success) throw new GithubError("outcome_unknown");
  const comment = read.data.addPullRequestReviewThreadReply.comment;
  return {
    commentId: comment.id,
    url: comment.url ? safeGithubUrl(comment.url) : null,
  };
}

/** Resolves a review thread (idempotent on GitHub). */
export async function resolveThread(
  client: GithubClient,
  input: { threadId: string },
): Promise<{ isResolved: true }> {
  const parsed = resolveInput.safeParse(input);
  if (!parsed.success) throw rejected();
  const data = await send(client, RESOLVE, { threadId: parsed.data.threadId });
  if (!resolveResponse.safeParse(data).success)
    throw new GithubError("outcome_unknown");
  return { isResolved: true };
}

/** Adds a PR conversation comment (the reply to a general comment). */
export async function addPrComment(
  client: GithubClient,
  input: { prNodeId: string; body: string },
): Promise<{ commentId: string; url: string | null }> {
  const parsed = commentInput.safeParse(input);
  if (!parsed.success) throw rejected();
  const data = await send(client, COMMENT, {
    subjectId: parsed.data.prNodeId,
    body: parsed.data.body,
  });
  const read = commentResponse.safeParse(data);
  if (!read.success) throw new GithubError("outcome_unknown");
  const node = read.data.addComment.commentEdge.node;
  return { commentId: node.id, url: node.url ? safeGithubUrl(node.url) : null };
}
