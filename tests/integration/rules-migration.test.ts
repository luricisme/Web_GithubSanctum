import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";

// Feature 006: the four rule set and model tables, as documented in
// specs/006-setup-rules-models/data-model.md.
const db = getDb();

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});

beforeEach(async () => {
  await db.execute(sql`delete from rule_sets`);
  await db.execute(sql`delete from model_settings`);
});

afterAll(async () => {
  await db.execute(sql`delete from rule_sets`);
  await db.execute(sql`delete from model_settings`);
  await db.$client.end();
});

it("migrating twice changes nothing", async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  const rows = await db.execute(
    sql`select table_name from information_schema.tables
        where table_schema = 'public' and table_name in ('rule_sets','rule_set_repos','rules','model_settings')`,
  );
  expect(rows).toHaveLength(4);
});

it("keeps rule set names unique ignoring case", async () => {
  await db.execute(sql`insert into rule_sets (name) values ('TypeScript')`);
  await expect(
    db.execute(sql`insert into rule_sets (name) values ('typescript')`),
  ).rejects.toThrow();
});

it("cascades a delete to rules and repositories", async () => {
  const [set] = await db.execute(
    sql`insert into rule_sets (name, scope) values ('A', 'selected') returning id`,
  );
  await db.execute(
    sql`insert into rules (rule_set_id, title, severity) values (${set.id}, 'T', 'nit')`,
  );
  await db.execute(
    sql`insert into rule_set_repos (rule_set_id, owner, name) values (${set.id}, 'acme', 'web')`,
  );
  await expect(
    db.execute(
      sql`insert into rule_set_repos (rule_set_id, owner, name) values (${set.id}, 'ACME', 'Web')`,
    ),
  ).rejects.toThrow();
  await db.execute(sql`delete from rule_sets where id = ${set.id}`);
  const rules = await db.execute(sql`select 1 from rules`);
  const repos = await db.execute(sql`select 1 from rule_set_repos`);
  expect(rules).toHaveLength(0);
  expect(repos).toHaveLength(0);
});

it("refuses a severity or a scope outside the lists", async () => {
  const [set] = await db.execute(
    sql`insert into rule_sets (name) values ('B') returning id`,
  );
  await expect(
    db.execute(
      sql`insert into rules (rule_set_id, title, severity) values (${set.id}, 'T', 'critical')`,
    ),
  ).rejects.toThrow();
  await expect(
    db.execute(sql`insert into rule_sets (name, scope) values ('C', 'some')`),
  ).rejects.toThrow();
});

it("refuses a default model that is not ticked", async () => {
  await expect(
    db.execute(
      sql`insert into model_settings (id, ticked, review_default) values (1, '["m-1"]'::jsonb, 'm-2')`,
    ),
  ).rejects.toThrow();
  await db.execute(
    sql`insert into model_settings (id, ticked, review_default, resolve_default) values (1, '["m-1"]'::jsonb, 'm-1', null)`,
  );
});
