import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// The documented schema is specs/003-github-connection-inbox/data-model.md and, for the PR detail
// tables and columns, specs/004-pr-detail-readonly/data-model.md, and for the rule set and model
// tables, specs/006-setup-rules-models/data-model.md, and for the review draft tables,
// specs/007-ai-review-line-comments/data-model.md, and for the linked-issues setting and the run's
// issues snapshot, specs/011-linked-issues/data-model.md, and for the resolve flow,
// specs/009-resolve-comments-flow/data-model.md (constitution XIII).
// The GitHub token and the Jira and Zephyr values are never stored here.

/** Baseline table: proves setup and repeatable migrations (data-model.md). */
export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Exactly one row (id = 1), created with defaults on first start. */
export const settings = pgTable(
  "settings",
  {
    id: smallint("id").primaryKey().default(1),
    repoScope: text("repo_scope").notNull().default("all_except_hidden"),
    keepReviewed: boolean("keep_reviewed").notNull().default(true),
    reposFolder: text("repos_folder"),
    fetchTime: text("fetch_time").notNull().default("06:00"),
    autostart: boolean("autostart").notNull().default(true),
    openBrowser: boolean("open_browser").notNull().default(false),
    notifications: boolean("notifications").notNull().default(true),
    diffLayout: text("diff_layout").notNull().default("unified"),
    /** Feature 009: pre-tick "also resolve thread" in the reply step (a no-change reply is never pre-ticked). */
    alsoResolveDefault: boolean("also_resolve_default")
      .notNull()
      .default(false),
    /** Feature 012: preselected in the Submit dialog, and the language of AI drafts. */
    defaultVerdict: text("default_verdict").notNull().default("COMMENT"),
    draftLanguage: text("draft_language").notNull().default("English"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("settings_singleton", sql`${t.id} = 1`),
    check(
      "settings_default_verdict",
      sql`${t.defaultVerdict} in ('COMMENT', 'APPROVE', 'REQUEST_CHANGES')`,
    ),
    check("settings_diff_layout", sql`${t.diffLayout} in ('unified', 'split')`),
    check(
      "settings_repo_scope",
      sql`${t.repoScope} in ('all_except_hidden', 'only_selected')`,
    ),
    check(
      "settings_fetch_time",
      sql`${t.fetchTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
  ],
);

/** One hidden or selected repository or owner; an empty name means the whole owner. */
export const scopeRules = pgTable(
  "scope_rules",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(),
    owner: text("owner").notNull(),
    name: text("name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("scope_rules_kind", sql`${t.kind} in ('hidden', 'selected')`),
    uniqueIndex("scope_rules_unique").on(t.kind, t.owner, t.name),
  ],
);

/** Every repository the token can access, refreshed by each fetch (picker source). */
export const knownRepositories = pgTable(
  "known_repositories",
  {
    id: serial("id").primaryKey(),
    owner: text("owner").notNull(),
    name: text("name").notNull(),
    isPrivate: boolean("is_private").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("known_repositories_lower_unique").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.name})`,
    ),
  ],
);

/** One row per fetch attempt; the latest rows drive the UI. */
export const fetchRuns = pgTable(
  "fetch_runs",
  {
    id: serial("id").primaryKey(),
    trigger: text("trigger").notNull(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    retryAt: timestamp("retry_at", { withTimezone: true }),
    failures: jsonb("failures")
      .$type<{ ssoOrganizations: string[]; notes: string[] }>()
      .notNull()
      .default({ ssoOrganizations: [], notes: [] }),
    newCounts: jsonb("new_counts").$type<{
      reviewRequests: number;
      newComments: number;
      newReviews: number;
    } | null>(),
    notification: text("notification").notNull().default("not_applicable"),
  },
  (t) => [
    check(
      "fetch_runs_trigger",
      sql`${t.trigger} in ('scheduled', 'catch_up', 'manual')`,
    ),
    check(
      "fetch_runs_status",
      sql`${t.status} in ('running', 'success', 'partial', 'failed')`,
    ),
    uniqueIndex("fetch_runs_scheduled_for_unique")
      .on(t.scheduledFor)
      .where(sql`${t.scheduledFor} is not null`),
    // At most one running fetch: "one fetch at a time" as a database fact (spec FR-012).
    uniqueIndex("fetch_runs_one_running")
      .on(sql`(true)`)
      .where(sql`${t.status} = 'running'`),
  ],
);

/** The state of each PR from the last successful or partial fetch. */
export const pullRequests = pgTable(
  "pull_requests",
  {
    list: text("list").notNull(),
    nodeId: text("node_id").notNull(),
    reviewReason: text("review_reason"),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    authorLogin: text("author_login").notNull(),
    headRef: text("head_ref").notNull(),
    baseRef: text("base_ref").notNull(),
    isDraft: boolean("is_draft").notNull(),
    ciState: text("ci_state").notNull(),
    reviewState: text("review_state").notNull(),
    unresolvedThreads: integer("unresolved_threads").notNull().default(0),
    changedFiles: integer("changed_files").notNull().default(0),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    commentsCount: integer("comments_count").notNull().default(0),
    reviewsCount: integer("reviews_count").notNull().default(0),
    // Times of comments, reviews and commits not made by me (newest 100 of each, ascending); the
    // inbox "new" badge counts those later than pr_open_state.opened_at (research R1).
    activity: jsonb("activity")
      .$type<{ comments: string[]; reviews: string[]; commits: string[] }>()
      .notNull()
      .default({ comments: [], reviews: [], commits: [] }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    runId: integer("run_id")
      .notNull()
      .references(() => fetchRuns.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.list, t.nodeId] }),
    check("pull_requests_list", sql`${t.list} in ('mine', 'review')`),
    check(
      "pull_requests_review_reason",
      sql`${t.reviewReason} is null or ${t.reviewReason} in ('requested', 'reviewed_changed')`,
    ),
    index("pull_requests_list_updated").on(t.list, t.updatedAt.desc()),
    index("pull_requests_repo").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.repo})`,
    ),
  ],
);

// Feature 004 (specs/004-pr-detail-readonly/data-model.md). The four tables below are keyed by the
// PR's GraphQL node id and have no foreign key to pull_requests, which each fetch replaces as a
// whole; the fetch run and the detail loader clean them up explicitly (rule P1).

/** What I had seen of a PR when I last opened it; written only by `recordOpen`. */
export const prOpenState = pgTable("pr_open_state", {
  nodeId: text("node_id").primaryKey(),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
  marksSince: timestamp("marks_since", { withTimezone: true }),
});

/** A file I marked viewed, tied to the file's blob sha so a change clears the mark. */
export const prViewedFiles = pgTable(
  "pr_viewed_files",
  {
    nodeId: text("node_id").notNull(),
    path: text("path").notNull(),
    contentSha: text("content_sha").notNull(),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.nodeId, t.path] })],
);

/** A general comment or review summary I marked done (local only, never sent to GitHub). */
export const prDoneItems = pgTable(
  "pr_done_items",
  {
    nodeId: text("node_id").notNull(),
    itemId: text("item_id").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.nodeId, t.itemId] })],
);

/** The last good live load of a PR that is open and in my fetched lists (offline reading). */
export const prDetailCache = pgTable(
  "pr_detail_cache",
  {
    nodeId: text("node_id").primaryKey(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    headOid: text("head_oid").notNull(),
    loadedAt: timestamp("loaded_at", { withTimezone: true }).notNull(),
    patchesStored: boolean("patches_stored").notNull().default(true),
    payload: jsonb("payload").$type<unknown>().notNull(),
  },
  (t) => [
    index("pr_detail_cache_address").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.repo})`,
      t.number,
    ),
  ],
);

// Feature 006 (specs/006-setup-rules-models/data-model.md). Personal rule sets and model choices;
// nothing here is ever sent to GitHub.

/** A named group of my rules. Row order is list order. */
export const ruleSets = pgTable(
  "rule_sets",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    scope: text("scope").notNull().default("all"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("rule_sets_scope", sql`${t.scope} in ('all', 'selected')`),
    uniqueIndex("rule_sets_name_unique").on(sql`lower(${t.name})`),
  ],
);

/** The repositories a `selected` rule set applies to. */
export const ruleSetRepos = pgTable(
  "rule_set_repos",
  {
    ruleSetId: integer("rule_set_id")
      .notNull()
      .references(() => ruleSets.id, { onDelete: "cascade" }),
    owner: text("owner").notNull(),
    name: text("name").notNull(),
  },
  (t) => [
    uniqueIndex("rule_set_repos_unique").on(
      t.ruleSetId,
      sql`lower(${t.owner})`,
      sql`lower(${t.name})`,
    ),
  ],
);

/** One review guideline; order within a set is the id. */
export const rules = pgTable(
  "rules",
  {
    id: serial("id").primaryKey(),
    ruleSetId: integer("rule_set_id")
      .notNull()
      .references(() => ruleSets.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    severity: text("severity").notNull(),
    rationale: text("rationale").notNull().default(""),
    fileScope: jsonb("file_scope").$type<string[]>().notNull().default([]),
    goodExample: text("good_example"),
    badExample: text("bad_example"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "rules_severity",
      sql`${t.severity} in ('blocker', 'major', 'minor', 'nit')`,
    ),
    index("rules_set_id").on(t.ruleSetId, t.id),
  ],
);

/** Exactly one row (id = 1): the models I allow in the run panel and the two defaults. */
export const modelSettings = pgTable(
  "model_settings",
  {
    id: smallint("id").primaryKey().default(1),
    ticked: jsonb("ticked").$type<string[]>().notNull().default([]),
    reviewDefault: text("review_default"),
    resolveDefault: text("resolve_default"),
    lastList: jsonb("last_list").$type<unknown>(),
    listedAt: timestamp("listed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("model_settings_singleton", sql`${t.id} = 1`),
    check(
      "model_settings_review_ticked",
      sql`${t.reviewDefault} is null or jsonb_exists(${t.ticked}, ${t.reviewDefault})`,
    ),
    check(
      "model_settings_resolve_ticked",
      sql`${t.resolveDefault} is null or jsonb_exists(${t.ticked}, ${t.resolveDefault})`,
    ),
  ],
);

// Feature 007 (specs/007-ai-review-line-comments/data-model.md). The local draft review, the runs that
// produced its findings, what became of each finding, and the log of writes. Keyed by the PR's node id
// with no foreign key to pull_requests (each fetch replaces that table as a whole). Nothing here is sent
// to GitHub except what the user submits.

/** One row per press of Review with AI or Self-review (the audit fields of the 005 decision record). */
export const reviewRuns = pgTable(
  "review_runs",
  {
    id: serial("id").primaryKey(),
    nodeId: text("node_id").notNull(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull().default("running"),
    failureReason: text("failure_reason"),
    stage: text("stage").notNull().default("worktree"),
    batch: integer("batch").notNull().default(0),
    batches: integer("batches").notNull().default(0),
    model: text("model").notNull(),
    ruleSetIds: jsonb("rule_set_ids").$type<number[]>().notNull().default([]),
    noRules: boolean("no_rules").notNull().default(false),
    instruction: text("instruction"),
    range: text("range").notNull().default("whole"),
    sinceOid: text("since_oid"),
    fileScope: jsonb("file_scope").$type<string[] | null>(),
    headOid: text("head_oid").notNull(),
    baseOid: text("base_oid").notNull(),
    findingsKept: integer("findings_kept").notNull().default(0),
    findingsDropped: integer("findings_dropped").notNull().default(0),
    dropped: jsonb("dropped")
      .$type<{ path: string; line: number; side: string; reason: string }[]>()
      .notNull()
      .default([]),
    partialFiles: integer("partial_files").notNull().default(0),
    failedBatches: jsonb("failed_batches")
      .$type<{ batch: number; files: string[]; reason: string }[]>()
      .notNull()
      .default([]),
    retryOf: integer("retry_of"),
    /** Feature 011: the issues loaded for this run (an IssueSnapshot, src/lib/issues/schema.ts); null = none. */
    linkedIssues: jsonb("linked_issues").$type<unknown>(),
    /** The process that runs it: a row is swept only when that process is gone. */
    ownerPid: integer("owner_pid"),
    failureDetail: text("failure_detail"),
    cliVersion: text("cli_version"),
    cliPath: text("cli_path"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
  },
  (t) => [
    check("review_runs_mode", sql`${t.mode} in ('review', 'self')`),
    check(
      "review_runs_status",
      sql`${t.status} in ('running', 'done', 'failed', 'cancelled')`,
    ),
    check("review_runs_range", sql`${t.range} in ('whole', 'since_last')`),
    index("review_runs_node").on(t.nodeId, t.id.desc()),
    // One running run per PR, as a database fact.
    uniqueIndex("review_runs_one_running")
      .on(t.nodeId)
      .where(sql`${t.status} = 'running'`),
  ],
);

/** One local draft review per PR; a `self` draft is never submittable. */
export const reviewDrafts = pgTable(
  "review_drafts",
  {
    nodeId: text("node_id").primaryKey(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    mode: text("mode").notNull(),
    state: text("state").notNull().default("open"),
    verdict: text("verdict"),
    summary: text("summary").notNull().default(""),
    submitState: text("submit_state").notNull().default("idle"),
    submitStartedAt: timestamp("submit_started_at", { withTimezone: true }),
    submitHeadOid: text("submit_head_oid"),
    submitCommentCount: integer("submit_comment_count"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedUrl: text("submitted_url"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("review_drafts_mode", sql`${t.mode} in ('review', 'self')`),
    check(
      "review_drafts_state",
      sql`${t.state} in ('open', 'submitted', 'closed_readonly')`,
    ),
    check(
      "review_drafts_verdict",
      sql`${t.verdict} is null or ${t.verdict} in ('COMMENT', 'APPROVE', 'REQUEST_CHANGES')`,
    ),
    check(
      "review_drafts_submit_state",
      sql`${t.submitState} in ('idle', 'sending', 'unknown')`,
    ),
    check(
      "review_drafts_self_no_verdict",
      sql`${t.mode} <> 'self' or ${t.verdict} is null`,
    ),
    check(
      "review_drafts_closed_at",
      sql`${t.state} <> 'closed_readonly' or ${t.closedAt} is not null`,
    ),
    check(
      "review_drafts_submitted_at",
      sql`${t.state} <> 'submitted' or ${t.submittedAt} is not null`,
    ),
  ],
);

/** One comment of a draft: an AI finding, one I wrote, or one imported from a GitHub pending review. */
export const draftComments = pgTable(
  "draft_comments",
  {
    id: serial("id").primaryKey(),
    nodeId: text("node_id")
      .notNull()
      .references(() => reviewDrafts.nodeId, { onDelete: "cascade" }),
    source: text("source").notNull(),
    runId: integer("run_id").references(() => reviewRuns.id, {
      onDelete: "set null",
    }),
    path: text("path").notNull(),
    side: text("side").notNull(),
    line: integer("line").notNull(),
    startLine: integer("start_line"),
    anchoredOid: text("anchored_oid").notNull(),
    severity: text("severity"),
    ruleTitle: text("rule_title"),
    ruleSetName: text("rule_set_name"),
    explanation: text("explanation").notNull().default(""),
    body: text("body").notNull(),
    suggestion: text("suggestion"),
    originalBody: text("original_body"),
    originalSuggestion: text("original_suggestion"),
    edited: boolean("edited").notNull().default(false),
    state: text("state").notNull().default("active"),
    deleteReason: text("delete_reason"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    githubCommentId: text("github_comment_id"),
    githubFlag: text("github_flag"),
    similarThreadId: text("similar_thread_id"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "draft_comments_source",
      sql`${t.source} in ('ai', 'mine', 'github_pending')`,
    ),
    check("draft_comments_side", sql`${t.side} in ('LEFT', 'RIGHT')`),
    check("draft_comments_line", sql`${t.line} >= 1`),
    check(
      "draft_comments_range",
      sql`${t.startLine} is null or (${t.startLine} >= 1 and ${t.startLine} <= ${t.line})`,
    ),
    check(
      "draft_comments_severity",
      sql`${t.severity} is null or ${t.severity} in ('blocker', 'major', 'minor', 'nit')`,
    ),
    check("draft_comments_state", sql`${t.state} in ('active', 'deleted')`),
    check(
      "draft_comments_reason",
      sql`${t.deleteReason} is null or (${t.state} = 'deleted' and ${t.deleteReason} in ('wrong', 'not_relevant', 'duplicate', 'too_minor'))`,
    ),
    check(
      "draft_comments_suggestion_right",
      sql`${t.suggestion} is null or ${t.side} = 'RIGHT'`,
    ),
    check(
      "draft_comments_flag",
      sql`${t.githubFlag} is null or ${t.githubFlag} in ('changed_on_github', 'missing_on_github')`,
    ),
    check("draft_comments_body", sql`length(${t.body}) between 1 and 60000`),
    index("draft_comments_node").on(t.nodeId, t.id),
    uniqueIndex("draft_comments_github_unique")
      .on(t.nodeId, t.githubCommentId)
      .where(sql`${t.githubCommentId} is not null`),
  ],
);

/** What became of each AI finding; append-only, holds no comment text, outlives the draft. */
export const findingOutcomes = pgTable(
  "finding_outcomes",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id"),
    // The comment these rows belong to, so a restore can remove its `deleted` row; null after the draft is gone.
    commentId: integer("comment_id"),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    ruleTitle: text("rule_title"),
    ruleSetName: text("rule_set_name"),
    severity: text("severity"),
    outcome: text("outcome").notNull(),
    reason: text("reason"),
    edited: boolean("edited").notNull().default(false),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "finding_outcomes_outcome",
      sql`${t.outcome} in ('posted', 'deleted', 'dismissed', 'replaced', 'left_unposted', 'fixed')`,
    ),
    index("finding_outcomes_comment").on(t.commentId),
  ],
);

/** The local record of every write (constitution XI); feature 010 added the page that reads it. */
export const activityEntries = pgTable(
  "activity_entries",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    kind: text("kind").notNull(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number"),
    what: text("what").notNull(),
    whereText: text("where_text").notNull(),
    source: text("source").notNull(),
    detail: jsonb("detail")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    result: text("result").notNull().default("ok"),
  },
  (t) => [
    check(
      "activity_entries_kind",
      sql`${t.kind} in ('review_submitted', 'pending_review_deleted', 'worktree_prepared', 'clone', 'commit_pushed', 'thread_reply', 'thread_resolved', 'pr_comment', 'quick_check')`,
    ),
    index("activity_entries_at").on(t.at.desc()),
  ],
);

/**
 * Feature 011 (specs/011-linked-issues/data-model.md): a row means "Fetch linked Jira issues" is on for the
 * repository. No foreign key: `known_repositories` is rebuilt on every fetch, so a flag there would be lost.
 */
export const linkedIssueRepos = pgTable(
  "linked_issue_repos",
  {
    owner: text("owner").notNull(),
    name: text("name").notNull(),
  },
  (t) => [
    uniqueIndex("linked_issue_repos_unique").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.name})`,
    ),
  ],
);

// ---------------------------------------------------------------------------------------------------------------
// Feature 009 (specs/009-resolve-comments-flow/data-model.md): resolve runs, proposals, pushes, reply ledger,
// quick check. None of these holds a credential.
// ---------------------------------------------------------------------------------------------------------------

/** One Copilot fix run for one PR at one head commit. */
export const resolveRuns = pgTable(
  "resolve_runs",
  {
    id: serial("id").primaryKey(),
    nodeId: text("node_id").notNull(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    kind: text("kind").notNull().default("resolve"),
    status: text("status").notNull().default("running"),
    failureReason: text("failure_reason"),
    stage: text("stage").notNull().default("worktree"),
    model: text("model").notNull(),
    ruleSetIds: jsonb("rule_set_ids").$type<number[]>().notNull().default([]),
    noRules: boolean("no_rules").notNull().default(false),
    instruction: text("instruction"),
    headOid: text("head_oid").notNull(),
    baseOid: text("base_oid").notNull(),
    ownerPid: integer("owner_pid"),
    failureDetail: text("failure_detail"),
    targetCount: integer("target_count").notNull().default(0),
    proposalsKept: integer("proposals_kept").notNull().default(0),
    proposalsFailed: integer("proposals_failed").notNull().default(0),
    failed: jsonb("failed")
      .$type<{ ref: string; reason: string }[]>()
      .notNull()
      .default([]),
    cliVersion: text("cli_version"),
    cliPath: text("cli_path"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
  },
  (t) => [
    check("resolve_runs_kind", sql`${t.kind} in ('resolve', 'fix_findings')`),
    check(
      "resolve_runs_status",
      sql`${t.status} in ('running', 'done', 'failed', 'cancelled')`,
    ),
    check("resolve_runs_targets", sql`${t.targetCount} between 0 and 20`),
    index("resolve_runs_node").on(t.nodeId, t.id.desc()),
    // One running run per PR, as a database fact.
    uniqueIndex("resolve_runs_one_running")
      .on(t.nodeId)
      .where(sql`${t.status} = 'running'`),
  ],
);

/** What a pushed commit contained; one row per commit and push attempt. */
export const resolvePushes = pgTable(
  "resolve_pushes",
  {
    id: serial("id").primaryKey(),
    nodeId: text("node_id").notNull(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    commitOid: text("commit_oid"),
    pushedOid: text("pushed_oid"),
    branch: text("branch").notNull(),
    message: text("message").notNull(),
    files: jsonb("files")
      .$type<{ path: string; source: "ai" | "hand" }[]>()
      .notNull()
      .default([]),
    proposalIds: jsonb("proposal_ids").$type<number[]>().notNull().default([]),
    outcome: text("outcome").notNull(),
    failureReason: text("failure_reason"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("resolve_pushes_outcome", sql`${t.outcome} in ('pushed', 'failed')`),
    index("resolve_pushes_node").on(t.nodeId, t.id.desc()),
  ],
);

/** The AI's answer for one comment or finding, and what I did with it. */
export const resolveProposals = pgTable(
  "resolve_proposals",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id")
      .notNull()
      .references(() => resolveRuns.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    ref: text("ref").notNull(),
    targetKind: text("target_kind").notNull(),
    targetPath: text("target_path"),
    targetLine: integer("target_line"),
    noChange: boolean("no_change").notNull().default(false),
    explanation: text("explanation").notNull(),
    reply: text("reply").notNull().default(""),
    edits: jsonb("edits").$type<unknown>().notNull().default([]),
    diff: text("diff").notNull().default(""),
    diffEdited: boolean("diff_edited").notNull().default(false),
    state: text("state").notNull().default("proposed"),
    approvedSeq: integer("approved_seq"),
    applyError: text("apply_error"),
    regenOf: integer("regen_of"),
    headOid: text("head_oid").notNull(),
    pushId: integer("push_id").references(() => resolvePushes.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "resolve_proposals_target_kind",
      sql`${t.targetKind} in ('thread', 'general', 'finding')`,
    ),
    check(
      "resolve_proposals_state",
      sql`${t.state} in ('proposed', 'approved', 'rejected', 'applied', 'apply_failed', 'pushed', 'superseded', 'out_of_date')`,
    ),
    uniqueIndex("resolve_proposals_live")
      .on(t.nodeId, t.ref)
      .where(sql`${t.state} <> 'superseded'`),
    index("resolve_proposals_run").on(t.runId),
  ],
);

/** The reply ledger: a row is what guarantees a reply or a resolve is never sent twice. */
export const resolveReplies = pgTable(
  "resolve_replies",
  {
    id: serial("id").primaryKey(),
    nodeId: text("node_id").notNull(),
    proposalId: integer("proposal_id").references(() => resolveProposals.id, {
      onDelete: "set null",
    }),
    pushId: integer("push_id").references(() => resolvePushes.id, {
      onDelete: "set null",
    }),
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull(),
    body: text("body").notNull(),
    alsoResolve: boolean("also_resolve").notNull().default(false),
    state: text("state").notNull().default("draft"),
    resolveState: text("resolve_state").notNull().default("none"),
    error: text("error"),
    githubCommentId: text("github_comment_id"),
    sendingAt: timestamp("sending_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "resolve_replies_target_kind",
      sql`${t.targetKind} in ('thread', 'general')`,
    ),
    check(
      "resolve_replies_state",
      sql`${t.state} in ('draft', 'sending', 'sent', 'failed', 'skipped')`,
    ),
    check(
      "resolve_replies_resolve_state",
      sql`${t.resolveState} in ('none', 'pending', 'done', 'failed', 'skipped')`,
    ),
    uniqueIndex("resolve_replies_unique").on(
      t.nodeId,
      t.targetId,
      sql`coalesce(${t.pushId}, 0)`,
    ),
  ],
);

/** The last quick check of a PR's worktree; the fingerprint tells whether it is out of date. */
export const resolveQuickChecks = pgTable(
  "resolve_quick_checks",
  {
    nodeId: text("node_id").primaryKey(),
    status: text("status").notNull(),
    outputTail: text("output_tail").notNull().default(""),
    exitCode: integer("exit_code"),
    durationMs: integer("duration_ms").notNull().default(0),
    fingerprint: text("fingerprint").notNull(),
    ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "resolve_quick_checks_status",
      sql`${t.status} in ('passed', 'failed', 'timed_out')`,
    ),
  ],
);

/**
 * The quick check command per repository. No foreign key: `known_repositories` is rebuilt on every fetch
 * (same reason as `linked_issue_repos`). A missing row means no quick check.
 */
export const quickCheckCommands = pgTable(
  "quick_check_commands",
  {
    owner: text("owner").notNull(),
    name: text("name").notNull(),
    command: text("command").notNull(),
  },
  (t) => [
    uniqueIndex("quick_check_commands_unique").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.name})`,
    ),
  ],
);

/** Feature 012: the draft language of one repository, over `settings.draft_language`. */
export const repoLanguages = pgTable(
  "repo_languages",
  {
    owner: text("owner").notNull(),
    name: text("name").notNull(),
    language: text("language").notNull(),
  },
  (t) => [
    uniqueIndex("repo_languages_unique").on(
      sql`lower(${t.owner})`,
      sql`lower(${t.name})`,
    ),
  ],
);
