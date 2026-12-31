ALTER TABLE "resolve_runs" ADD COLUMN "owner_pid" integer;--> statement-breakpoint
ALTER TABLE "resolve_runs" ADD COLUMN "failure_detail" text;--> statement-breakpoint
ALTER TABLE "review_runs" ADD COLUMN "owner_pid" integer;--> statement-breakpoint
ALTER TABLE "review_runs" ADD COLUMN "failure_detail" text;--> statement-breakpoint
UPDATE "resolve_runs" SET "status" = 'failed', "failure_reason" = 'interrupted', "finished_at" = now() WHERE "status" = 'running';--> statement-breakpoint
UPDATE "review_runs" SET "status" = 'failed', "failure_reason" = 'interrupted', "finished_at" = now() WHERE "status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "resolve_runs_one_running" ON "resolve_runs" USING btree ("node_id") WHERE "resolve_runs"."status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "review_runs_one_running" ON "review_runs" USING btree ("node_id") WHERE "review_runs"."status" = 'running';