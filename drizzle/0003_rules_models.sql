CREATE TABLE "model_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"ticked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"review_default" text,
	"resolve_default" text,
	"last_list" jsonb,
	"listed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_settings_singleton" CHECK ("model_settings"."id" = 1),
	CONSTRAINT "model_settings_review_ticked" CHECK ("model_settings"."review_default" is null or jsonb_exists("model_settings"."ticked", "model_settings"."review_default")),
	CONSTRAINT "model_settings_resolve_ticked" CHECK ("model_settings"."resolve_default" is null or jsonb_exists("model_settings"."ticked", "model_settings"."resolve_default"))
);
--> statement-breakpoint
CREATE TABLE "rule_set_repos" (
	"rule_set_id" integer NOT NULL,
	"owner" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rule_sets" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"scope" text DEFAULT 'all' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rule_sets_scope" CHECK ("rule_sets"."scope" in ('all', 'selected'))
);
--> statement-breakpoint
CREATE TABLE "rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"rule_set_id" integer NOT NULL,
	"title" text NOT NULL,
	"severity" text NOT NULL,
	"rationale" text DEFAULT '' NOT NULL,
	"file_scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"good_example" text,
	"bad_example" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rules_severity" CHECK ("rules"."severity" in ('blocker', 'major', 'minor', 'nit'))
);
--> statement-breakpoint
ALTER TABLE "rule_set_repos" ADD CONSTRAINT "rule_set_repos_rule_set_id_rule_sets_id_fk" FOREIGN KEY ("rule_set_id") REFERENCES "public"."rule_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_rule_set_id_rule_sets_id_fk" FOREIGN KEY ("rule_set_id") REFERENCES "public"."rule_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rule_set_repos_unique" ON "rule_set_repos" USING btree ("rule_set_id",lower("owner"),lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rule_sets_name_unique" ON "rule_sets" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "rules_set_id" ON "rules" USING btree ("rule_set_id","id");