import { z } from "zod";

// The value types of the linked-issues feature (specs/011-linked-issues/data-model.md). Plain data, no
// I/O, no credential. A stored snapshot is only ever read through `issueSnapshotSchema.safeParse`.

/** A Jira key: upper case project prefix (Jira allows more than its default of 10 characters), a dash, a number. */
export const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,19}-\d{1,7}$/;
export const isIssueKey = (value: string): boolean => ISSUE_KEY.test(value);

export const MAX_FOUND_KEYS = 20;
export const MAX_LINKED_ISSUES = 50;

const keySchema = z.string().regex(ISSUE_KEY);
const text = (max: number) => z.string().max(max);

export const foundKeySchema = z.object({
  key: keySchema,
  /** Changed-file paths and/or "diff", "branch", "title", "body". */
  sources: z
    .array(z.string().max(4096))
    .min(1)
    .max(MAX_FOUND_KEYS * 5),
  /** 1 file name, 2 diff line, 3 branch, title or body link; the lowest wins. */
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
export type FoundKey = z.infer<typeof foundKeySchema>;

const commentSchema = z.object({
  author: text(200),
  created: text(40),
  text: text(2048),
});

const stepSchema = z.object({
  index: z.number().int().min(1),
  step: text(2048),
  data: text(2048),
  result: text(2048),
});

export const loadedIssueSchema = z.object({
  key: keySchema,
  origin: z.enum(["found", "linked"]),
  linkedFrom: z.object({ key: keySchema, relation: text(100) }).nullable(),
  type: text(60),
  status: text(60),
  resolution: text(60).nullable(),
  summary: text(300),
  labels: z.array(text(60)).max(20),
  description: text(8192),
  comments: z.array(commentSchema).max(10),
  links: z.array(z.object({ key: keySchema, relation: text(100) })).max(100),
  steps: z.array(stepSchema).max(200).nullable(),
  sourceFiles: z.array(z.string().max(4096)).max(500),
  openDefect: z.boolean(),
  markdown: text(64 * 1024),
});
export type LoadedIssue = z.infer<typeof loadedIssueSchema>;

export const ISSUE_FAILURE_REASONS = [
  "not_found",
  "forbidden",
  "unavailable",
  "timed_out",
  "unauthorized",
] as const;
export type IssueFailureReason = (typeof ISSUE_FAILURE_REASONS)[number];

export const issueFailureSchema = z.object({
  key: keySchema,
  reason: z.enum(ISSUE_FAILURE_REASONS),
  origin: z.enum(["found", "linked"]),
  /** A found key that answered 404 was most likely caught by mistake: kept for the audit, not shown. */
  silent: z.boolean(),
});
export type IssueFailure = z.infer<typeof issueFailureSchema>;

export const ISSUE_NOTICES = [
  "unauthorized",
  "timed_out",
  "zephyr_failed",
] as const;
export type IssueNotice = (typeof ISSUE_NOTICES)[number];

export const issueSnapshotSchema = z.object({
  version: z.literal(1),
  loadedAt: text(40),
  jiraBaseUrl: z.string().max(300),
  found: z.array(foundKeySchema).max(MAX_FOUND_KEYS),
  issues: z.array(loadedIssueSchema).max(MAX_FOUND_KEYS + MAX_LINKED_ISSUES),
  failures: z.array(issueFailureSchema).max(MAX_FOUND_KEYS + MAX_LINKED_ISSUES),
  notices: z.array(z.enum(ISSUE_NOTICES)).max(ISSUE_NOTICES.length),
  leftOutKeys: z.number().int().min(0),
  leftOutLinked: z.number().int().min(0),
});
export type IssueSnapshot = z.infer<typeof issueSnapshotSchema>;

// ---- what the browser gets: keys, types, statuses, reasons and counts, never issue text ----

/** null: the feature is off or Jira is not set up; keys null: the PR could not be read just now. */
export type LinkedIssuesLine = null | {
  keys: string[] | null;
  leftOut: number;
};

export const issuesResultSchema = z.object({
  loaded: z.array(
    z.object({
      key: z.string(),
      type: z.string(),
      status: z.string(),
      /** The Jira page of the issue, or "" when the site address is not a plain https origin. */
      url: z.string(),
      openDefect: z.boolean(),
      linkedFrom: z.string().nullable(),
    }),
  ),
  failed: z.array(
    z.object({ key: z.string(), reason: z.enum(ISSUE_FAILURE_REASONS) }),
  ),
  notices: z.array(z.enum(ISSUE_NOTICES)),
  leftOutKeys: z.number().int().min(0),
  leftOutLinked: z.number().int().min(0),
});
export type IssuesResult = z.infer<typeof issuesResultSchema>;
