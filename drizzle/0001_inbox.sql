CREATE TABLE "fetch_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"trigger" text NOT NULL,
	"scheduled_for" timestamp with time zone,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text NOT NULL,
	"error_code" text,
	"retry_at" timestamp with time zone,
	"failures" jsonb DEFAULT '{"ssoOrganizations":[],"notes":[]}'::jsonb NOT NULL,
	"new_counts" jsonb,
	"notification" text DEFAULT 'not_applicable' NOT NULL,
	CONSTRAINT "fetch_runs_trigger" CHECK ("fetch_runs"."trigger" in ('scheduled', 'catch_up', 'manual')),
	CONSTRAINT "fetch_runs_status" CHECK ("fetch_runs"."status" in ('running', 'success', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "known_repositories" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pull_requests" (
	"list" text NOT NULL,
	"node_id" text NOT NULL,
	"review_reason" text,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"author_login" text NOT NULL,
	"head_ref" text NOT NULL,
	"base_ref" text NOT NULL,
	"is_draft" boolean NOT NULL,
	"ci_state" text NOT NULL,
	"review_state" text NOT NULL,
	"unresolved_threads" integer DEFAULT 0 NOT NULL,
	"changed_files" integer DEFAULT 0 NOT NULL,
	"additions" integer DEFAULT 0 NOT NULL,
	"deletions" integer DEFAULT 0 NOT NULL,
	"comments_count" integer DEFAULT 0 NOT NULL,
	"reviews_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"run_id" integer NOT NULL,
	CONSTRAINT "pull_requests_list_node_id_pk" PRIMARY KEY("list","node_id"),
	CONSTRAINT "pull_requests_list" CHECK ("pull_requests"."list" in ('mine', 'review')),
	CONSTRAINT "pull_requests_review_reason" CHECK ("pull_requests"."review_reason" is null or "pull_requests"."review_reason" in ('requested', 'reviewed_changed'))
);
--> statement-breakpoint
CREATE TABLE "scope_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"owner" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scope_rules_kind" CHECK ("scope_rules"."kind" in ('hidden', 'selected'))
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"repo_scope" text DEFAULT 'all_except_hidden' NOT NULL,
	"keep_reviewed" boolean DEFAULT true NOT NULL,
	"repos_folder" text,
	"fetch_time" text DEFAULT '06:00' NOT NULL,
	"autostart" boolean DEFAULT true NOT NULL,
	"open_browser" boolean DEFAULT false NOT NULL,
	"notifications" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_singleton" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_repo_scope" CHECK ("settings"."repo_scope" in ('all_except_hidden', 'only_selected')),
	CONSTRAINT "settings_fetch_time" CHECK ("settings"."fetch_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "pull_requests" ADD CONSTRAINT "pull_requests_run_id_fetch_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."fetch_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fetch_runs_scheduled_for_unique" ON "fetch_runs" USING btree ("scheduled_for") WHERE "fetch_runs"."scheduled_for" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "fetch_runs_one_running" ON "fetch_runs" USING btree ((true)) WHERE "fetch_runs"."status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "known_repositories_lower_unique" ON "known_repositories" USING btree (lower("owner"),lower("name"));--> statement-breakpoint
CREATE INDEX "pull_requests_list_updated" ON "pull_requests" USING btree ("list","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "pull_requests_repo" ON "pull_requests" USING btree (lower("owner"),lower("repo"));--> statement-breakpoint
CREATE UNIQUE INDEX "scope_rules_unique" ON "scope_rules" USING btree ("kind","owner","name");