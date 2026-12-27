import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";

// Feature 009: tables and constraints of specs/009-resolve-comments-flow/data-model.md.
const db = getDb();

const clean = async () => {
  await db.execute(sql`delete from resolve_runs`);
  await db.execute(sql`delete from resolve_pushes`);
  await db.execute(sql`delete from quick_check_commands`);
  await db.execute(sql`delete from activity_entries where owner = 'acme-mig'`);
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});
beforeEach(clean);
afterAll(async () => {
  await clean();
  await db.$client.end();
});

const run = async () => {
  const rows = await db.execute<{ id: number }>(sql`insert into resolve_runs
    (node_id, owner, repo, number, model, head_oid, base_oid)
    values ('N1', 'acme-mig', 'web', 1, 'm', ${"a".repeat(40)}, ${"b".repeat(40)}) returning id`);
  return rows[0].id;
};
const proposal = (runId: number, state: string) =>
  db.execute(sql`insert into resolve_proposals
    (run_id, node_id, ref, target_kind, explanation, state, head_oid)
    values (${runId}, 'N1', 'thread:T1', 'thread', 'x', ${state}, ${"a".repeat(40)})`);

it("allows one live proposal per target and any number of superseded ones", async () => {
  const id = await run();
  await proposal(id, "proposed");
  await expect(proposal(id, "approved")).rejects.toThrow();
  await proposal(id, "superseded");
  await proposal(id, "superseded");
});

it("refuses an unknown proposal state and more than 20 targets", async () => {
  const id = await run();
  await expect(proposal(id, "weird")).rejects.toThrow();
  await expect(
    db.execute(sql`insert into resolve_runs
      (node_id, owner, repo, number, model, head_oid, base_oid, target_count)
      values ('N2', 'acme-mig', 'web', 1, 'm', 'a', 'b', 21)`),
  ).rejects.toThrow();
});

it("cascades proposals when a run is deleted", async () => {
  const id = await run();
  await proposal(id, "proposed");
  await db.execute(sql`delete from resolve_runs where id = ${id}`);
  const rows = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from resolve_proposals where run_id = ${id}`,
  );
  expect(rows[0].n).toBe(0);
});

it("treats quick check commands case-insensitively per repository", async () => {
  await db.execute(
    sql`insert into quick_check_commands (owner, name, command) values ('Acme', 'Web', 'node a.js')`,
  );
  await expect(
    db.execute(
      sql`insert into quick_check_commands (owner, name, command) values ('acme', 'web', 'node b.js')`,
    ),
  ).rejects.toThrow();
});

it("accepts the new activity kinds and refuses an unknown one", async () => {
  for (const kind of [
    "commit_pushed",
    "thread_reply",
    "thread_resolved",
    "pr_comment",
    "quick_check",
  ]) {
    await db.execute(sql`insert into activity_entries
      (kind, owner, repo, what, where_text, source)
      values (${kind}, 'acme-mig', 'web', 'w', 'w', 's')`);
  }
  await expect(
    db.execute(sql`insert into activity_entries
      (kind, owner, repo, what, where_text, source)
      values ('nope', 'acme-mig', 'web', 'w', 'w', 's')`),
  ).rejects.toThrow();
});

it("allows the fixed finding outcome and has the settings column", async () => {
  await db.execute(sql`insert into finding_outcomes (owner, repo, number, outcome)
    values ('acme-mig', 'web', 1, 'fixed')`);
  await db.execute(sql`delete from finding_outcomes where owner = 'acme-mig'`);
  const rows = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from information_schema.columns where table_name = 'settings' and column_name = 'also_resolve_default'`,
  );
  expect(rows[0].n).toBe(1);
});

it("migrating twice changes nothing", async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await migrate(db, { migrationsFolder: "drizzle" });
});
