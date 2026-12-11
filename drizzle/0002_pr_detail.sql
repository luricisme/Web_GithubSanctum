CREATE TABLE "pr_detail_cache" (
	"node_id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"number" integer NOT NULL,
	"head_oid" text NOT NULL,
	"loaded_at" timestamp with time zone NOT NULL,
	"patches_stored" boolean DEFAULT true NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pr_done_items" (
	"node_id" text NOT NULL,
	"item_id" text NOT NULL,
	"done_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pr_done_items_node_id_item_id_pk" PRIMARY KEY("node_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "pr_open_state" (
	"node_id" text PRIMARY KEY NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"marks_since" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pr_viewed_files" (
	"node_id" text NOT NULL,
	"path" text NOT NULL,
	"content_sha" text NOT NULL,
	"viewed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pr_viewed_files_node_id_path_pk" PRIMARY KEY("node_id","path")
);
--> statement-breakpoint
ALTER TABLE "pull_requests" ADD COLUMN "activity" jsonb DEFAULT '{"comments":[],"reviews":[],"commits":[]}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "diff_layout" text DEFAULT 'unified' NOT NULL;--> statement-breakpoint
CREATE INDEX "pr_detail_cache_address" ON "pr_detail_cache" USING btree (lower("owner"),lower("repo"),"number");--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_diff_layout" CHECK ("settings"."diff_layout" in ('unified', 'split'));