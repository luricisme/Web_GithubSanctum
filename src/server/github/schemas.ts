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

// A commit's author or committer: the account behind it, when GitHub can tell (null for an
// unlinked e-mail address).
const actor = z
  .object({ user: z.object({ login: z.string() }).nullable().optional() })
  .nullable()
  .optional();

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
  // The newest commit, for the CI state. The query selects it as `lastCommit` and keeps `commits`
  // for the activity times below; a recorded 003 answer has only `commits` with this shape.
  lastCommit: connection(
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
  commits: connection(
    z.object({
      commit: z.object({
        oid: z.string().optional(),
        statusCheckRollup: z
          .object({ state: z.string() })
          .nullable()
          .optional(),
        committedDate: z.string().nullable().optional(),
        author: actor,
        committer: actor,
      }),
    }),
  ).optional(),
  comments: connection(
    z.object({
      createdAt: z.string(),
      author: z.object({ login: z.string() }).nullable().optional(),
    }),
  ).optional(),
  viewerLatestReview: z
    .object({ commit: z.object({ oid: z.string() }).nullable().optional() })
    .nullable()
    .optional(),
  reviewThreads: threadsSchema,
  totalCommentsCount: z.number().int().min(0).nullable().optional(),
  reviews: z
    .object({
      totalCount: z.number().int().min(0),
      nodes: z
        .array(
          z
            .object({
              state: z.string().optional(),
              submittedAt: z.string().nullable().optional(),
              author: z.object({ login: z.string() }).nullable().optional(),
            })
            .nullable(),
        )
        .default([]),
    })
    .optional(),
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

// ---------------------------------------------------------------------------------------------
// PR detail (feature 004, contracts/github-operations.md). Nodes of the timeline and the threads
// are kept as `unknown` in the page schemas and checked one by one in map.ts, so one odd node is
// skipped instead of failing the whole page.

const maybeLogin = z.object({ login: z.string() }).nullable().optional();
const maybeText = z.string().nullable().optional();

export const prStateSchema = z.object({
  id: z.string().min(1),
  state: z.string(),
  url: z.string().nullable().optional(),
});

export const prDetailNodeSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().min(1),
  title: z.string(),
  url: z.string(),
  state: z.string(),
  isDraft: z.boolean().default(false),
  body: maybeText,
  createdAt: z.string(),
  updatedAt: z.string(),
  author: maybeLogin,
  baseRefName: z.string().min(1),
  headRefName: z.string().min(1),
  headRefOid: z.string().min(1),
  isCrossRepository: z.boolean().default(false),
  reviewDecision: z.string().nullable().optional(),
  changedFiles: z.number().int().min(0).default(0),
  additions: z.number().int().min(0).default(0),
  deletions: z.number().int().min(0).default(0),
  commits: connection(
    z.object({
      commit: z.object({
        statusCheckRollup: z
          .object({ state: z.string() })
          .nullable()
          .optional(),
      }),
    }),
  ).optional(),
  timelineItems: z.object({
    pageInfo,
    nodes: z.array(z.unknown()).default([]),
  }),
  reviewThreads: z.object({
    pageInfo,
    nodes: z.array(z.unknown()).default([]),
  }),
});
export type PrDetailNode = z.infer<typeof prDetailNodeSchema>;

export const prDetailResponseSchema = z.object({
  repository: z
    .object({ pullRequest: z.unknown().nullable().optional() })
    .nullable(),
  viewer: z.object({ login: z.string().min(1) }),
});

export const timelineNodeSchema = z.discriminatedUnion("__typename", [
  z.object({
    __typename: z.literal("IssueComment"),
    id: z.string().min(1),
    body: maybeText,
    createdAt: z.string(),
    url: maybeText,
    author: maybeLogin,
  }),
  z.object({
    __typename: z.literal("PullRequestReview"),
    id: z.string().min(1),
    state: z.string(),
    body: maybeText,
    submittedAt: maybeText,
    url: maybeText,
    author: maybeLogin,
    comments: z.object({ totalCount: z.number().int().min(0) }).optional(),
  }),
  z.object({
    __typename: z.literal("PullRequestCommit"),
    id: z.string().min(1),
    url: maybeText,
    commit: z.object({
      oid: z.string().min(1),
      messageHeadline: maybeText,
      authoredDate: z.string(),
      author: z
        .object({ name: maybeText, user: maybeLogin })
        .nullable()
        .optional(),
    }),
  }),
]);
export type TimelineNode = z.infer<typeof timelineNodeSchema>;

export const threadNodeSchema = z.object({
  id: z.string().min(1),
  isResolved: z.boolean(),
  isOutdated: z.boolean().default(false),
  path: z.string(),
  line: z.number().int().nullable().optional(),
  startLine: z.number().int().nullable().optional(),
  originalLine: z.number().int().nullable().optional(),
  diffSide: z.string().nullable().optional(),
  resolvedBy: maybeLogin,
  comments: z.object({
    totalCount: z.number().int().min(0).default(0),
    nodes: z
      .array(
        z
          .object({
            id: z.string().min(1),
            body: maybeText,
            createdAt: z.string(),
            url: maybeText,
            diffHunk: maybeText,
            author: maybeLogin,
          })
          .nullable(),
      )
      .default([]),
  }),
});
export type ThreadNode = z.infer<typeof threadNodeSchema>;

export const prTimelinePageSchema = z.object({
  node: z
    .object({
      timelineItems: z.object({
        pageInfo,
        nodes: z.array(z.unknown()).default([]),
      }),
    })
    .nullable(),
});

export const prReviewThreadsPageSchema = z.object({
  node: z
    .object({
      reviewThreads: z.object({
        pageInfo,
        nodes: z.array(z.unknown()).default([]),
      }),
    })
    .nullable(),
});

export const restFileSchema = z.object({
  filename: z.string().min(1),
  status: z.string(),
  additions: z.number().int().min(0),
  deletions: z.number().int().min(0),
  changes: z.number().int().min(0).optional(),
  sha: z.string().min(1),
  previous_filename: maybeText,
  patch: maybeText,
});
export type RestFileItem = z.infer<typeof restFileSchema>;
export const restFilesPageSchema = z.array(restFileSchema);
