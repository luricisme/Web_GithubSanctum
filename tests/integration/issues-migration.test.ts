import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";

// Feature 011: the linked_issue_repos table and the review_runs.linked_issues column, as documented in
// specs/011-linked-issues/data-model.md.
const db = getDb();

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(async () => {
  await db.execute(sql`delete from linked_issue_repos`);
  await db.execute(sql`delete from review_runs`);
});
afterAll(async () => {
  await db.execute(sql`delete from linked_issue_repos`);
  await db.execute(sql`delete from review_runs`);
  await db.$client.end();
});

it("refuses a repository that differs only in letter case", async () => {
  await db.execute(
    sql`insert into linked_issue_repos (owner, name) values ('Acme', 'Web')`,
  );
  await expect(
    db.execute(
      sql`insert into linked_issue_repos (owner, name) values ('acme', 'web')`,
    ),
  ).rejects.toThrow();
  await db.execute(
    sql`insert into linked_issue_repos (owner, name) values ('acme', 'other')`,
  );
});

it("has a nullable linked_issues column on review_runs that takes a jsonb object", async () => {
  const insert = (value: unknown) =>
    db.execute(sql`insert into review_runs
      (node_id, owner, repo, number, mode, model, head_oid, base_oid, linked_issues, status)
      values ('N1', 'acme', 'web', 1, 'review', 'm', ${"a".repeat(40)}, ${"b".repeat(40)}, ${value === null ? null : JSON.stringify(value)}::jsonb, 'done')`);
  await insert(null);
  await insert({ version: 1, issues: [] });
  const rows = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from review_runs where linked_issues is null`,
  );
  expect(rows[0].n).toBe(1);
});

it("migrating twice changes nothing", async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await migrate(db, { migrationsFolder: "drizzle" });
  const rows = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from information_schema.columns where table_name = 'review_runs' and column_name = 'linked_issues'`,
  );
  expect(rows[0].n).toBe(1);
});
