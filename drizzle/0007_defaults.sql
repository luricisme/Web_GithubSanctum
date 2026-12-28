CREATE TABLE "repo_languages" (
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"language" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "default_verdict" text DEFAULT 'COMMENT' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "draft_language" text DEFAULT 'English' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "repo_languages_unique" ON "repo_languages" USING btree (lower("owner"),lower("name"));--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_default_verdict" CHECK ("settings"."default_verdict" in ('COMMENT', 'APPROVE', 'REQUEST_CHANGES'));