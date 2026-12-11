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

// The documented schema is specs/003-github-connection-inbox/data-model.md (constitution XIII).
// The GitHub token is never stored here.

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
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("settings_singleton", sql`${t.id} = 1`),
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
