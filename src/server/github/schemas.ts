import { z } from "zod";

// Zod schemas for the GitHub responses the operations read (constitution Technology Stack:
// Zod for all external input). Only the fields the app uses are kept; everything else is dropped.
// An unexpected shape fails the parse and becomes the `unknown` failure code.

export const viewerSchema = z.object({ login: z.string().min(1) });

export const repositoryItemSchema = z.object({
  name: z.string().min(1),
  private: z.boolean().default(false),
  archived: z.boolean().default(false),
  owner: z.object({ login: z.string().min(1) }),
});
export const repositoryListSchema = z.array(repositoryItemSchema);

const connection = <T extends z.ZodType>(node: T) =>
  z.object({ nodes: z.array(node.nullable()).default([]) });

const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});

const threadsSchema = z.object({
  totalCount: z.number().int().min(0),
  pageInfo,
  nodes: z.array(z.object({ isResolved: z.boolean() }).nullable()).default([]),
});

export const pullRequestNodeSchema = z.object({
  __typename: z.literal("PullRequest"),
  id: z.string().min(1),
  number: z.number().int().min(1),
  title: z.string(),
  url: z.string(),
  isDraft: z.boolean(),
  updatedAt: z.string(),
  repository: z.object({ nameWithOwner: z.string().min(3) }),
  author: z.object({ login: z.string() }).nullable().optional(),
  headRefName: z.string(),
  baseRefName: z.string(),
  headRefOid: z.string(),
  changedFiles: z.number().int().min(0).default(0),
  additions: z.number().int().min(0).default(0),
  deletions: z.number().int().min(0).default(0),
  reviewDecision: z.string().nullable().optional(),
  latestOpinionatedReviews: connection(
    z.object({ state: z.string() }),
  ).optional(),
  commits: connection(
    z.object({
      commit: z.object({
        oid: z.string(),
        statusCheckRollup: z
          .object({ state: z.string() })
          .nullable()
          .optional(),
      }),
    }),
  ).optional(),
  viewerLatestReview: z
    .object({ commit: z.object({ oid: z.string() }).nullable().optional() })
    .nullable()
    .optional(),
  reviewThreads: threadsSchema,
  totalCommentsCount: z.number().int().min(0).nullable().optional(),
  reviews: z.object({ totalCount: z.number().int().min(0) }).optional(),
});
export type PullRequestNode = z.infer<typeof pullRequestNodeSchema>;

// Each search node is checked on its own (asPullRequestNode in map.ts), so an issue or a node
// hidden by a partial error is skipped instead of failing the whole page.
export const inboxSearchSchema = z.object({
  search: z.object({
    issueCount: z.number().int().min(0),
    pageInfo,
    nodes: z.array(z.unknown()).default([]),
  }),
});

export const prThreadsSchema = z.object({
  node: z
    .object({
      reviewThreads: z.object({
        pageInfo,
        nodes: z
          .array(z.object({ isResolved: z.boolean() }).nullable())
          .default([]),
      }),
    })
    .nullable(),
});
