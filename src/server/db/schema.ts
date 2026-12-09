import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Baseline table: proves setup and repeatable migrations (data-model.md). */
export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
