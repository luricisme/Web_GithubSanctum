import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getDb } from "@/server/db/client";

// Feature 004: the four PR detail tables and the two new columns, as documented in
// specs/004-pr-detail-readonly/data-model.md.
const db = getDb();

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});

afterAll(async () => {
  await db.$client.end();
});

async function columns(table: string) {
  const rows = await db.execute(
    sql`select column_name, data_type, is_nullable, column_default
        from information_schema.columns
        where table_schema = 'public' and table_name = ${table}
        order by ordinal_position`,
  );
  return rows.map((row) => ({
    name: row.column_name as string,
    type: row.data_type as string,
    nullable: row.is_nullable === "YES",
    default: row.column_default as string | null,
  }));
}

it("creates the four PR detail tables with the documented columns", async () => {
  const expected: Record<string, string[]> = {
    pr_open_state: ["node_id", "opened_at", "marks_since"],
    pr_viewed_files: ["node_id", "path", "content_sha", "viewed_at"],
    pr_done_items: ["node_id", "item_id", "done_at"],
    pr_detail_cache: [
      "node_id",
      "owner",
      "repo",
      "number",
      "head_oid",
      "loaded_at",
      "patches_stored",
      "payload",
    ],
  };
  for (const [table, names] of Object.entries(expected)) {
    const found = (await columns(table)).map((column) => column.name);
    expect(found).toEqual(names);
  }
  const open = await columns("pr_open_state");
  expect(open.find((c) => c.name === "marks_since")?.nullable).toBe(true);
  expect(open.find((c) => c.name === "opened_at")?.nullable).toBe(false);
});

it("keys viewed and done marks by PR and file or item", async () => {
  await db.execute(sql`delete from pr_viewed_files`);
  await db.execute(sql`delete from pr_done_items`);
  await db.execute(
    sql`insert into pr_viewed_files (node_id, path, content_sha, viewed_at) values ('n1', 'a.ts', 's1', now())`,
  );
  await expect(
    db.execute(
      sql`insert into pr_viewed_files (node_id, path, content_sha, viewed_at) values ('n1', 'a.ts', 's2', now())`,
    ),
  ).rejects.toThrow();
  await db.execute(
    sql`insert into pr_done_items (node_id, item_id, done_at) values ('n1', 'c1', now())`,
  );
  await expect(
    db.execute(
      sql`insert into pr_done_items (node_id, item_id, done_at) values ('n1', 'c1', now())`,
    ),
  ).rejects.toThrow();
  await db.execute(sql`delete from pr_viewed_files`);
  await db.execute(sql`delete from pr_done_items`);
});

it("has no foreign key from the PR detail tables to pull_requests", async () => {
  const rows = await db.execute(
    sql`select conrelid::regclass::text as t from pg_constraint
        where contype = 'f' and conrelid::regclass::text in
          ('pr_open_state', 'pr_viewed_files', 'pr_done_items', 'pr_detail_cache')`,
  );
  expect(rows).toHaveLength(0);
});

it("adds pull_requests.activity with an empty default", async () => {
  const activity = (await columns("pull_requests")).find(
    (c) => c.name === "activity",
  );
  expect(activity).toMatchObject({ type: "jsonb", nullable: false });

  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from fetch_runs`);
  const [run] = await db.execute(
    sql`insert into fetch_runs (trigger, started_at, status) values ('manual', now(), 'success') returning id`,
  );
  await db.execute(
    sql`insert into pull_requests
        (list, node_id, owner, repo, number, title, url, author_login, head_ref, base_ref,
         is_draft, ci_state, review_state, updated_at, run_id)
        values ('mine', 'n-activity', 'o', 'r', 1, 't', 'https://github.com/o/r/pull/1', 'me',
                'h', 'b', false, 'none', 'pending', now(), ${run.id})`,
  );
  const [row] = await db.execute(
    sql`select activity from pull_requests where node_id = 'n-activity'`,
  );
  expect(row.activity).toEqual({ comments: [], reviews: [], commits: [] });
  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from fetch_runs`);
});

it("adds settings.diff_layout, defaulting to unified and refusing other values", async () => {
  await db.execute(sql`delete from settings`);
  await db.execute(sql`insert into settings (id) values (1)`);
  const [row] = await db.execute(sql`select diff_layout from settings`);
  expect(row.diff_layout).toBe("unified");
  await db.execute(sql`update settings set diff_layout = 'split'`);
  await expect(
    db.execute(sql`update settings set diff_layout = 'wide'`),
  ).rejects.toThrow();
  await db.execute(sql`delete from settings`);
});

it("applies nothing on a second migrate", async () => {
  const count = async () =>
    (
      await db.execute(
        sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
      )
    )[0].n as number;
  const before = await count();
  await migrate(db, { migrationsFolder: "drizzle" });
  expect(await count()).toBe(before);
});
