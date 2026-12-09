CREATE TABLE "app_meta" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO "app_meta" ("key", "value") VALUES ('schema_marker', 'baseline') ON CONFLICT DO NOTHING;
