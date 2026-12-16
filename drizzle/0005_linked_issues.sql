CREATE TABLE "linked_issue_repos" (
	"owner" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_runs" ADD COLUMN "linked_issues" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "linked_issue_repos_unique" ON "linked_issue_repos" USING btree (lower("owner"),lower("name"));