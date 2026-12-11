import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { appMeta } from "@/server/db/schema";

const db = getDb();
const migrationsFolder = "drizzle";

async function snapshot() {
  const applied = await db.execute(
    sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
  );
  const rows = await db.select().from(appMeta);
  return { applied: applied[0].n, rows };
}

afterAll(async () => {
  await db.$client.end();
});

it("creates app_meta with exactly the baseline marker row (FR-007)", async () => {
  await migrate(db, { migrationsFolder });
  const rows = await db.select().from(appMeta);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ key: "schema_marker", value: "baseline" });
});

it("creates the inbox tables with their rules (Feature 003, data-model.md)", async () => {
  await migrate(db, { migrationsFolder });
  const tables = await db.execute(
    sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
  );
  const names = tables.map((row) => row.table_name as string);
  for (const name of [
    "settings",
    "scope_rules",
    "known_repositories",
    "pull_requests",
    "fetch_runs",
    "pr_open_state",
    "pr_viewed_files",
    "pr_done_items",
    "pr_detail_cache",
  ]) {
    expect(names).toContain(name);
  }

  // The settings table holds exactly one row.
  await db.execute(sql`delete from settings`);
  await db.execute(sql`insert into settings (id) values (1)`);
  await expect(
    db.execute(sql`insert into settings (id) values (2)`),
  ).rejects.toThrow();
  const defaults = await db.execute(
    sql`select repo_scope, keep_reviewed, fetch_time, autostart, open_browser, notifications from settings`,
  );
  expect(defaults[0]).toEqual({
    repo_scope: "all_except_hidden",
    keep_reviewed: true,
    fetch_time: "06:00",
    autostart: true,
    open_browser: false,
    notifications: true,
  });
  await expect(
    db.execute(sql`update settings set fetch_time = '25:00'`),
  ).rejects.toThrow();
  await db.execute(sql`delete from settings`);

  // One fetch at a time: a second running row is refused by the database.
  await db.execute(sql`delete from fetch_runs`);
  await db.execute(
    sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'running')`,
  );
  await expect(
    db.execute(
      sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'running')`,
    ),
  ).rejects.toThrow();
  await db.execute(sql`delete from fetch_runs`);
});

it("applies nothing on a second run and leaves the data unchanged (FR-007)", async () => {
  await migrate(db, { migrationsFolder });
  const before = await snapshot();
  await migrate(db, { migrationsFolder });
  const after = await snapshot();
  expect(after).toEqual(before);
});
