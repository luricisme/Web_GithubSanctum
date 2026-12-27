CREATE TABLE "quick_check_commands" (
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"command" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resolve_proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"node_id" text NOT NULL,
	"ref" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_path" text,
	"target_line" integer,
	"no_change" boolean DEFAULT false NOT NULL,
	"explanation" text NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"edits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"diff" text DEFAULT '' NOT NULL,
	"diff_edited" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'proposed' NOT NULL,
	"approved_seq" integer,
	"apply_error" text,
	"regen_of" integer,
	"head_oid" text NOT NULL,
	"push_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolve_proposals_target_kind" CHECK ("resolve_proposals"."target_kind" in ('thread', 'general', 'finding')),
	CONSTRAINT "resolve_proposals_state" CHECK ("resolve_proposals"."state" in ('proposed', 'approved', 'rejected', 'applied', 'apply_failed', 'pushed', 'superseded', 'out_of_date'))
);
--> statement-breakpoint
CREATE TABLE "resolve_pushes" (
	"id" serial PRIMARY KEY NOT NULL,
	"node_id" text NOT NULL,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"number" integer NOT NULL,
	"commit_oid" text,
	"pushed_oid" text,
	"branch" text NOT NULL,
	"message" text NOT NULL,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"proposal_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"outcome" text NOT NULL,
	"failure_reason" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolve_pushes_outcome" CHECK ("resolve_pushes"."outcome" in ('pushed', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "resolve_quick_checks" (
	"node_id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"output_tail" text DEFAULT '' NOT NULL,
	"exit_code" integer,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"fingerprint" text NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolve_quick_checks_status" CHECK ("resolve_quick_checks"."status" in ('passed', 'failed', 'timed_out'))
);
--> statement-breakpoint
CREATE TABLE "resolve_replies" (
	"id" serial PRIMARY KEY NOT NULL,
	"node_id" text NOT NULL,
	"proposal_id" integer,
	"push_id" integer,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"body" text NOT NULL,
	"also_resolve" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"resolve_state" text DEFAULT 'none' NOT NULL,
	"error" text,
	"github_comment_id" text,
	"sending_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolve_replies_target_kind" CHECK ("resolve_replies"."target_kind" in ('thread', 'general')),
	CONSTRAINT "resolve_replies_state" CHECK ("resolve_replies"."state" in ('draft', 'sending', 'sent', 'failed', 'skipped')),
	CONSTRAINT "resolve_replies_resolve_state" CHECK ("resolve_replies"."resolve_state" in ('none', 'pending', 'done', 'failed', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "resolve_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"node_id" text NOT NULL,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"number" integer NOT NULL,
	"kind" text DEFAULT 'resolve' NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"failure_reason" text,
	"stage" text DEFAULT 'worktree' NOT NULL,
	"model" text NOT NULL,
	"rule_set_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_rules" boolean DEFAULT false NOT NULL,
	"instruction" text,
	"head_oid" text NOT NULL,
	"base_oid" text NOT NULL,
	"target_count" integer DEFAULT 0 NOT NULL,
	"proposals_kept" integer DEFAULT 0 NOT NULL,
	"proposals_failed" integer DEFAULT 0 NOT NULL,
	"failed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cli_version" text,
	"cli_path" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	CONSTRAINT "resolve_runs_kind" CHECK ("resolve_runs"."kind" in ('resolve', 'fix_findings')),
	CONSTRAINT "resolve_runs_status" CHECK ("resolve_runs"."status" in ('running', 'done', 'failed', 'cancelled')),
	CONSTRAINT "resolve_runs_targets" CHECK ("resolve_runs"."target_count" between 0 and 20)
);
--> statement-breakpoint
ALTER TABLE "activity_entries" DROP CONSTRAINT "activity_entries_kind";--> statement-breakpoint
ALTER TABLE "finding_outcomes" DROP CONSTRAINT "finding_outcomes_outcome";--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "also_resolve_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "resolve_proposals" ADD CONSTRAINT "resolve_proposals_run_id_resolve_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."resolve_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolve_proposals" ADD CONSTRAINT "resolve_proposals_push_id_resolve_pushes_id_fk" FOREIGN KEY ("push_id") REFERENCES "public"."resolve_pushes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolve_replies" ADD CONSTRAINT "resolve_replies_proposal_id_resolve_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."resolve_proposals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resolve_replies" ADD CONSTRAINT "resolve_replies_push_id_resolve_pushes_id_fk" FOREIGN KEY ("push_id") REFERENCES "public"."resolve_pushes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "quick_check_commands_unique" ON "quick_check_commands" USING btree (lower("owner"),lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "resolve_proposals_live" ON "resolve_proposals" USING btree ("node_id","ref") WHERE "resolve_proposals"."state" <> 'superseded';--> statement-breakpoint
CREATE INDEX "resolve_proposals_run" ON "resolve_proposals" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "resolve_pushes_node" ON "resolve_pushes" USING btree ("node_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "resolve_replies_unique" ON "resolve_replies" USING btree ("node_id","target_id",coalesce("push_id", 0));--> statement-breakpoint
CREATE INDEX "resolve_runs_node" ON "resolve_runs" USING btree ("node_id","id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "activity_entries" ADD CONSTRAINT "activity_entries_kind" CHECK ("activity_entries"."kind" in ('review_submitted', 'pending_review_deleted', 'worktree_prepared', 'clone', 'commit_pushed', 'thread_reply', 'thread_resolved', 'pr_comment', 'quick_check'));--> statement-breakpoint
ALTER TABLE "finding_outcomes" ADD CONSTRAINT "finding_outcomes_outcome" CHECK ("finding_outcomes"."outcome" in ('posted', 'deleted', 'dismissed', 'replaced', 'left_unposted', 'fixed'));